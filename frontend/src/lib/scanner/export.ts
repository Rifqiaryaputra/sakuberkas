import { renderProcessedPage } from './render';
import type { ScannedPage } from './types';

export type OutputFormat = 'pdf' | 'jpg' | 'png';

export const OUTPUT_FORMATS: OutputFormat[] = ['pdf', 'jpg', 'png'];

export const OUTPUT_FORMAT_META: Record<
  OutputFormat,
  { label: string; extension: string; mimeType: string }
> = {
  pdf: { label: 'PDF', extension: '.pdf', mimeType: 'application/pdf' },
  jpg: { label: 'JPG', extension: '.jpg', mimeType: 'image/jpeg' },
  png: { label: 'PNG', extension: '.png', mimeType: 'image/png' },
};

export interface ScanImageFile {
  filename: string;
  blob: Blob;
  pageNumber: number;
}

export function sanitizeFileBase(value: string): string {
  const cleaned = value
    .trim()
    .replace(/\.(pdf|jpe?g|png)$/i, '')
    .replace(/[\\/:*?"<>|]/g, '_');
  return cleaned || 'Dokumen_Scan';
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export async function buildScanImageFiles(
  pages: ScannedPage[],
  format: Exclude<OutputFormat, 'pdf'>,
  baseName: string,
  onProgress?: (message: string) => void,
): Promise<ScanImageFile[]> {
  const mimeType = format === 'jpg' ? 'image/jpeg' : 'image/png';
  const extension = format === 'jpg' ? '.jpg' : '.png';
  const base = sanitizeFileBase(baseName);
  const isMultiPage = pages.length > 1;
  const files: ScanImageFile[] = [];

  for (let index = 0; index < pages.length; index += 1) {
    onProgress?.(`Merender halaman ${index + 1} dari ${pages.length}...`);
    await new Promise((resolve) => window.setTimeout(resolve, 20));

    const processed = renderProcessedPage(pages[index], 1800);
    const output = document.createElement('canvas');
    output.width = processed.width;
    output.height = processed.height;

    const ctx = output.getContext('2d');
    if (!ctx) {
      throw new Error('Browser tidak mendukung canvas.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, output.width, output.height);
    ctx.drawImage(processed, 0, 0);

    const blob = await new Promise<Blob>((resolve, reject) => {
      output.toBlob(
        (result) => {
          if (result) resolve(result);
          else reject(new Error('Gagal mengonversi halaman menjadi gambar.'));
        },
        mimeType,
        format === 'jpg' ? 0.92 : undefined,
      );
    });

    files.push({
      filename: isMultiPage
        ? `${base}_hal${index + 1}${extension}`
        : `${base}${extension}`,
      blob,
      pageNumber: index + 1,
    });
  }

  onProgress?.('Menyelesaikan file gambar...');
  return files;
}
