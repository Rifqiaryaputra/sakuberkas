/**
 * Client-side converters for the Konversi Dokumen workspace (PRD KONV-6).
 *
 * These run entirely in the browser: images -> PDF (pdf-lib), PDF -> JPG/PNG
 * (PDF.js canvas rendering), PDF -> Markdown (PDF.js text extraction).
 * No file ever leaves the device for these paths.
 */

import { loadPdfJs, PDFJS_CMAP_URL, PDFJS_STANDARD_FONTS_URL, PDFJS_WASM_URL } from '@/lib/pdfStudio/pdfjs';

export interface ClientConversionResult {
  blob: Blob;
  filename: string;
  /** Number of pages in the produced output (when applicable). */
  pageCount?: number;
  /** Human-readable summary shown in the done panel. */
  summary: string;
}

export interface ClientProgress {
  (percent: number, stage: string): void;
}

export class ClientConversionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ClientConversionError';
  }
}

function extensionOf(filename: string): string {
  return (filename.split('.').pop() ?? '').toLowerCase();
}

function baseNameOf(filename: string): string {
  return filename.replace(/\.[^/.]+$/, '') || 'dokumen';
}

async function fileToArrayBuffer(file: File): Promise<ArrayBuffer> {
  return file.arrayBuffer();
}

/** Detect image mime type from bytes (some browsers give empty file.type). */
async function detectImageType(file: File): Promise<'png' | 'jpg' | 'webp'> {
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  // PNG: 89 50 4E 47
  if (head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) return 'png';
  // JPEG: FF D8 FF
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'jpg';
  // WebP: RIFF....WEBP
  if (
    head[0] === 0x52 &&
    head[1] === 0x49 &&
    head[2] === 0x46 &&
    head[3] === 0x46 &&
    head[8] === 0x57 &&
    head[9] === 0x45 &&
    head[10] === 0x42 &&
    head[11] === 0x50
  ) {
    return 'webp';
  }
  const ext = extensionOf(file.name);
  if (ext === 'png') return 'png';
  if (ext === 'webp') return 'webp';
  return 'jpg';
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new ClientConversionError('Gagal membuat gambar hasil konversi.'));
      },
      mime,
      quality,
    );
  });
}

/** Combine multiple images into a single PDF using pdf-lib (client-side). */
export async function imagesToPdf(
  files: File[],
  onProgress?: ClientProgress,
): Promise<ClientConversionResult> {
  if (files.length === 0) throw new ClientConversionError('Tidak ada gambar untuk dikonversi.');
  const { PDFDocument } = await import('pdf-lib');
  const pdf = await PDFDocument.create();

  for (let index = 0; index < files.length; index += 1) {
    const file = files[index];
    const bytes = new Uint8Array(await fileToArrayBuffer(file));
    const type = await detectImageType(file);
    let image;
    try {
      if (type === 'png') image = await pdf.embedPng(bytes);
      else if (type === 'jpg') image = await pdf.embedJpg(bytes);
      else {
        // pdf-lib cannot embed WebP: convert via a canvas first.
        const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/webp' }));
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new ClientConversionError('Browser tidak mendukung canvas.');
        ctx.drawImage(bitmap, 0, 0);
        bitmap.close();
        const pngBlob = await canvasToBlob(canvas, 'image/png');
        image = await pdf.embedPng(new Uint8Array(await pngBlob.arrayBuffer()));
      }
    } catch {
      throw new ClientConversionError(
        `Gambar ${file.name} tidak dapat dibaca. Pastikan file tidak rusak.`,
      );
    }

    const page = pdf.addPage([image.width, image.height]);
    page.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height });
    onProgress?.(((index + 1) / files.length) * 90, `Menyiapkan halaman ${index + 1}`);
  }

  const bytes = await pdf.save();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  onProgress?.(100, 'Selesai');
  const firstBase = baseNameOf(files[0].name);
  const filename = files.length === 1 ? `${firstBase}.pdf` : `${firstBase}_dan_${files.length - 1}_lainnya.pdf`;
  return {
    blob: new Blob([copy], { type: 'application/pdf' }),
    filename,
    pageCount: files.length,
    summary: `${files.length} halaman PDF`,
  };
}

/** Load a PDF with PDF.js and render all pages into a single JPG/PNG image. */
export async function pdfToImage(
  file: File,
  format: 'jpg' | 'png',
  onProgress?: ClientProgress,
): Promise<ClientConversionResult> {
  const data = new Uint8Array(await fileToArrayBuffer(file));
  const pdfjs = await loadPdfJs();
  const loadingTask = pdfjs.getDocument({
    data: data.slice(),
    cMapUrl: PDFJS_CMAP_URL,
    cMapPacked: true,
    standardFontDataUrl: PDFJS_STANDARD_FONTS_URL,
    wasmUrl: PDFJS_WASM_URL,
  });

  let doc;
  try {
    doc = await loadingTask.promise;
  } catch (error) {
    const name =
      typeof error === 'object' && error !== null && 'name' in error
        ? String((error as { name?: unknown }).name)
        : '';
    if (name === 'PasswordException') {
      throw new ClientConversionError(
        'PDF terkunci password. Gunakan tab Optimasi & Keamanan di PDF Studio untuk Unlock terlebih dahulu.',
      );
    }
    throw new ClientConversionError('Gagal membaca file PDF. Pastikan file tidak rusak.');
  }

  try {
    const pageCount = doc.numPages;
    // Render pages top-to-bottom into a single tall canvas.
    const scale = 1.5;
    const canvases: HTMLCanvasElement[] = [];
    let maxWidth = 0;
    let totalHeight = 0;

    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
      const page = await doc.getPage(pageNumber);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const context = canvas.getContext('2d');
      if (!context) throw new ClientConversionError('Browser tidak mendukung canvas.');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, viewport, background: '#ffffff' }).promise;
      canvases.push(canvas);
      maxWidth = Math.max(maxWidth, canvas.width);
      totalHeight += canvas.height;
      onProgress?.((pageNumber / pageCount) * 85, `Merender halaman ${pageNumber}/${pageCount}`);
    }

    // Compose all pages into one output image.
    const output = document.createElement('canvas');
    output.width = maxWidth;
    output.height = totalHeight;
    const outCtx = output.getContext('2d');
    if (!outCtx) throw new ClientConversionError('Browser tidak mendukung canvas.');
    outCtx.fillStyle = '#ffffff';
    outCtx.fillRect(0, 0, output.width, output.height);
    let offsetY = 0;
    for (const canvas of canvases) {
      outCtx.drawImage(canvas, 0, offsetY);
      offsetY += canvas.height;
    }

    const mime = format === 'png' ? 'image/png' : 'image/jpeg';
    const blob = await canvasToBlob(output, mime, format === 'jpg' ? 0.9 : undefined);
    onProgress?.(100, 'Selesai');
    return {
      blob,
      filename: `${baseNameOf(file.name)}.${format}`,
      pageCount,
      summary: `${pageCount} halaman ${format.toUpperCase()}`,
    };
  } finally {
    await loadingTask.destroy().catch(() => undefined);
  }
}

/** Extract PDF text to Markdown in the browser using PDF.js. */
export async function pdfToMarkdown(
  file: File,
  onProgress?: ClientProgress,
): Promise<ClientConversionResult> {
  const data = new Uint8Array(await fileToArrayBuffer(file));
  const pdfjs = await loadPdfJs();
  const loadingTask = pdfjs.getDocument({
    data: data.slice(),
    cMapUrl: PDFJS_CMAP_URL,
    cMapPacked: true,
    standardFontDataUrl: PDFJS_STANDARD_FONTS_URL,
    wasmUrl: PDFJS_WASM_URL,
  });

  let doc;
  try {
    doc = await loadingTask.promise;
  } catch (error) {
    const name =
      typeof error === 'object' && error !== null && 'name' in error
        ? String((error as { name?: unknown }).name)
        : '';
    if (name === 'PasswordException') {
      throw new ClientConversionError('PDF terkunci password dan tidak dapat diekstrak.');
    }
    throw new ClientConversionError('Gagal membaca file PDF. Pastikan file tidak rusak.');
  }

  try {
    const title = baseNameOf(file.name);
    const pageCount = doc.numPages;
    const sections: string[] = [];

    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
      const page = await doc.getPage(pageNumber);
      const content = await page.getTextContent();
      const items: Array<{ str: string; transform: number[]; width: number }> = [];
      for (const entry of content.items) {
        if ('str' in entry && typeof entry.str === 'string' && entry.str.trim()) {
          items.push({
            str: entry.str,
            transform: entry.transform,
            width: entry.width,
          });
        }
      }

      const sorted = [...items].sort((a, b) => {
        const yDiff = b.transform[5] - a.transform[5];
        if (Math.abs(yDiff) > 2.5) return yDiff;
        return a.transform[4] - b.transform[4];
      });

      const lines: Array<{ y: number; text: string }> = [];
      let previousX = 0;
      for (const entry of sorted) {
        const y = entry.transform[5];
        const x = entry.transform[4];
        const lastLine = lines[lines.length - 1];
        const text = entry.str.replace(/\s+/g, ' ');

        if (lastLine && Math.abs(lastLine.y - y) <= 3) {
          const gap = x - previousX;
          const needsSpace =
            gap > (entry.width ?? 0) * 0.02 &&
            !lastLine.text.endsWith(' ') &&
            !text.startsWith(' ');
          lastLine.text += `${needsSpace ? ' ' : ''}${text}`;
        } else {
          lines.push({ y, text });
        }
        previousX = x + (entry.width ?? 0);
      }

      const cleaned = lines
        .map((line) => line.text.replace(/\s+/g, ' ').trim())
        .filter(Boolean);
      const body = cleaned.length
        ? cleaned.join('\n\n')
        : '_(Tidak ada teks yang dapat diekstrak dari halaman ini.)_';
      sections.push(`## Halaman ${pageNumber}\n\n${body}`);
      onProgress?.((pageNumber / pageCount) * 95, `Membaca halaman ${pageNumber}/${pageCount}`);
    }

    const markdown = `# ${title}\n\n_Diekspor dari SakuBerkas.\n\n${sections.join('\n\n')}\n`;
    onProgress?.(100, 'Selesai');
    return {
      blob: new Blob([markdown], { type: 'text/markdown;charset=utf-8' }),
      filename: `${title}.md`,
      pageCount,
      summary: `${pageCount} halaman Markdown`,
    };
  } finally {
    await loadingTask.destroy().catch(() => undefined);
  }
}
