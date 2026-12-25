import { applyScanFilter } from './filter';
import { drawWatermarkOnCanvas } from './watermark';
import type {
  OrientationMode,
  PaperSizeKey,
  ScanFilter,
  ScannedPage,
} from './types';

export const PAPER_SIZES: Record<'a4' | 'f4' | 'letter', [number, number]> = {
  a4: [595.28, 841.89],
  f4: [612.0, 936.0],
  letter: [612.0, 792.0],
};

export const FILTER_LABELS: Record<ScanFilter, string> = {
  original: 'Asli',
  magic: 'Ditingkatkan',
  bw: 'H&P',
};

/**
 * Merender satu halaman scan dari kanvas kertas yang sudah terpotong & diluruskan.
 */
export function renderProcessedPage(
  pageItem: Pick<ScannedPage, 'croppedCanvas' | 'rotation' | 'filter' | 'watermark'>,
  maxDim = 800,
): HTMLCanvasElement {
  const src = pageItem.croppedCanvas;
  const rot = (((pageItem.rotation || 0) % 360) + 360) % 360;
  const swap = rot === 90 || rot === 270;
  const rawW = swap ? src.height : src.width;
  const rawH = swap ? src.width : src.height;

  const scale = Math.min(1, maxDim / Math.max(rawW, rawH));
  const cw = Math.max(1, Math.round(rawW * scale));
  const ch = Math.max(1, Math.round(rawH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;

  ctx.save();
  ctx.translate(cw / 2, ch / 2);
  ctx.rotate((rot * Math.PI) / 180);
  const drawW = swap ? ch : cw;
  const drawH = swap ? cw : ch;
  ctx.drawImage(src, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  const filtered = applyScanFilter(canvas, pageItem.filter);
  return drawWatermarkOnCanvas(filtered, pageItem.watermark);
}

/**
 * Merender pratinjau lembar kertas PDF WYSIWYG otomatis tanpa margin (0 pt).
 */
export function renderPageSheetPreview(
  pageItem: Pick<ScannedPage, 'croppedCanvas' | 'rotation' | 'filter' | 'watermark'>,
  pageSizeKey: PaperSizeKey,
  orientationMode: OrientationMode,
  maxDim = 440,
): HTMLCanvasElement {
  const scanCanvas = renderProcessedPage(pageItem, maxDim);
  const imgW = scanCanvas.width;
  const imgH = scanCanvas.height;

  if (pageSizeKey === 'fit') {
    return scanCanvas;
  }

  const [baseW, baseH] = PAPER_SIZES[pageSizeKey] || PAPER_SIZES.a4;
  let isLandscape = false;
  if (orientationMode === 'landscape') isLandscape = true;
  else if (orientationMode === 'auto') isLandscape = imgW > imgH;
  const pageW = isLandscape ? baseH : baseW;
  const pageH = isLandscape ? baseW : baseH;

  const scaleToPreview = maxDim / Math.max(pageW, pageH);
  const sheetW = Math.max(40, Math.round(pageW * scaleToPreview));
  const sheetH = Math.max(40, Math.round(pageH * scaleToPreview));

  const sheetCanvas = document.createElement('canvas');
  sheetCanvas.width = sheetW;
  sheetCanvas.height = sheetH;
  const ctx = sheetCanvas.getContext('2d');
  if (!ctx) return sheetCanvas;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, sheetW, sheetH);

  const fitScale = Math.min(sheetW / imgW, sheetH / imgH);
  const drawW = imgW * fitScale;
  const drawH = imgH * fitScale;
  ctx.drawImage(scanCanvas, (sheetW - drawW) / 2, (sheetH - drawH) / 2, drawW, drawH);
  return sheetCanvas;
}
