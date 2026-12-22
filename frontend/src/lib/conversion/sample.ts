/**
 * Sample files for the "Coba pakai file sampel" button (PRD KONV-3).
 *
 * Generated entirely in the browser (no network). Only PDF and an image
 * sample are needed because those exercise all three client-side paths
 * (PDF -> JPG/PNG, PDF -> Markdown, image -> PDF) and the PDF -> DOCX/XLSX
 * backend paths.
 */

import type { FormatId } from './formats';

export interface SampleFile {
  file: File;
  format: FormatId;
}

/** Build a tiny 2-page PDF sample (mirrors PDF Studio sample content). */
async function buildSamplePdfFile(): Promise<File> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const pages: Array<{ heading: string; lines: string[] }> = [
    {
      heading: 'Proposal Proyek 2026',
      lines: [
        'Dokumen contoh ini dibuat sepenuhnya di browser untuk mencoba',
        'halaman Konversi Dokumen SakuBerkas.',
        '',
        'Konversi PDF ke Word memakai pdf2docx di backend, sedangkan PDF',
        'ke gambar dan Markdown diproses langsung di browser Anda.',
        '',
        'Tidak ada file yang dikirim ke server untuk konversi ringan.',
      ],
    },
    {
      heading: 'Ringkasan Anggaran',
      lines: [
        'Halaman kedua berisi contoh teks untuk menguji ekstraksi',
        'Markdown dan konversi ke gambar JPG atau PNG.',
        '',
        'Total estimasi biaya: Rp 12.500.000 untuk tahap pertama.',
      ],
    },
  ];

  pages.forEach((pageData, index) => {
    const page = doc.addPage([595.28, 841.89]);
    page.drawRectangle({
      x: 0,
      y: 760,
      width: 595.28,
      height: 81.89,
      color: rgb(0.93, 0.95, 1),
    });
    page.drawText('SAKUBERKAS', {
      x: 56,
      y: 796,
      size: 10,
      font: bold,
      color: rgb(0.29, 0.35, 0.88),
    });
    page.drawText(pageData.heading, {
      x: 56,
      y: 740,
      size: 22,
      font: bold,
      color: rgb(0.06, 0.09, 0.16),
    });
    let y = 690;
    for (const line of pageData.lines) {
      if (line) {
        page.drawText(line, {
          x: 56,
          y,
          size: 11,
          font: regular,
          color: rgb(0.2, 0.25, 0.33),
        });
      }
      y -= 21;
    }
    page.drawText(`Halaman ${index + 1} dari ${pages.length}`, {
      x: 56,
      y: 44,
      size: 9,
      font: regular,
      color: rgb(0.45, 0.5, 0.58),
    });
  });

  const bytes = await doc.save();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new File([copy], 'Proposal_Proyek_2026.pdf', { type: 'application/pdf' });
}

/** Build a small sample PNG with a gradient-ish background and label. */
async function buildSamplePngFile(): Promise<File> {
  const canvas = document.createElement('canvas');
  canvas.width = 800;
  canvas.height = 600;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available');
  const gradient = ctx.createLinearGradient(0, 0, 800, 600);
  gradient.addColorStop(0, '#5b6bf0');
  gradient.addColorStop(1, '#c7d2fe');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 800, 600);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 44px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SakuBerkas', 400, 260);
  ctx.font = '20px Inter, system-ui, sans-serif';
  ctx.fillText('Contoh gambar untuk konversi ke PDF', 400, 320);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result) resolve(result);
      else reject(new Error('Gagal membuat PNG sampel'));
    }, 'image/png');
  });

  return new File([blob], 'Contoh_Gambar_Sampel.png', { type: 'image/png' });
}

/**
 * Pick a sample matched to the chosen target format so "Coba pakai file sampel"
 * always results in a valid conversion.
 */
export async function createSampleFile(target: FormatId): Promise<SampleFile> {
  if (target === 'pdf') {
    // Image -> PDF sample (client-side)
    return { file: await buildSamplePngFile(), format: 'png' };
  }
  // PDF source for PDF -> jpg/png/md/docx/xlsx
  return { file: await buildSamplePdfFile(), format: 'pdf' };
}
