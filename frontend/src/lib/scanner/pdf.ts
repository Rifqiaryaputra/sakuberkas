import { PDFDocument } from 'pdf-lib';
import { PAPER_SIZES, renderProcessedPage } from './render';
import type { OrientationMode, PaperSizeKey, ScannedPage } from './types';

export interface BuildScanPdfOptions {
  pageSize: PaperSizeKey;
  orientation: OrientationMode;
  onProgress?: (message: string) => void;
}

export async function buildScanPdf(
  pages: ScannedPage[],
  { pageSize, orientation, onProgress }: BuildScanPdfOptions,
): Promise<Blob> {
  const pdfDoc = await PDFDocument.create();

  for (let i = 0; i < pages.length; i++) {
    onProgress?.(`Menyusun halaman ${i + 1} dari ${pages.length}...`);
    await new Promise((resolve) => setTimeout(resolve, 25));

    const pageItem = pages[i];
    const hiResCanvas = renderProcessedPage(pageItem, 1650);
    const jpgDataUrl = hiResCanvas.toDataURL('image/jpeg', 0.9);
    const jpgImage = await pdfDoc.embedJpg(jpgDataUrl);

    const imgW = hiResCanvas.width;
    const imgH = hiResCanvas.height;

    let pageW: number;
    let pageH: number;
    if (pageSize === 'fit') {
      const baseWidth = 595.28;
      pageW = baseWidth;
      pageH = (imgH / imgW) * baseWidth;
    } else {
      const [baseW, baseH] = PAPER_SIZES[pageSize] || PAPER_SIZES.a4;
      let isLandscape = false;
      if (orientation === 'landscape') isLandscape = true;
      else if (orientation === 'auto') isLandscape = imgW > imgH;
      pageW = isLandscape ? baseH : baseW;
      pageH = isLandscape ? baseW : baseH;
    }

    const pdfPage = pdfDoc.addPage([pageW, pageH]);
    const scale = Math.min(pageW / imgW, pageH / imgH);
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    pdfPage.drawImage(jpgImage, {
      x: (pageW - drawW) / 2,
      y: (pageH - drawH) / 2,
      width: drawW,
      height: drawH,
    });
  }

  onProgress?.('Menyimpan dokumen PDF akhir...');
  const pdfBytes = await pdfDoc.save();
  return new Blob([pdfBytes as BlobPart], { type: 'application/pdf' });
}
