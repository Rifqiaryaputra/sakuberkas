import {
  A4_PIXELS_H,
  A4_PIXELS_W,
  type ColorMode,
  DPI,
  LAYOUT_CONFIG,
  type LayoutType,
  type MixQuantities,
  MM_TO_INCH,
  MIX_GAP_MM,
  MIX_MARGIN_MM,
  MIX_QUEUE_ORDER,
  type PhotoSizeKey,
} from './constants';

export interface LayoutPlacement {
  type: PhotoSizeKey;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LayoutPlacements {
  placements: LayoutPlacement[];
  overCapacity: boolean;
  totalPlanned: number;
}

export function getLayoutPlacements(
  layoutType: LayoutType,
  quantities: MixQuantities,
): LayoutPlacements {
  if (layoutType !== 'custom') {
    const config = LAYOUT_CONFIG[layoutType];
    const photoWidthPx = (config.photoWidthMM / MM_TO_INCH) * DPI;
    const photoHeightPx = (config.photoHeightMM / MM_TO_INCH) * DPI;
    const gapPx = (config.gapMM / MM_TO_INCH) * DPI;

    const contentWidthPx =
      config.cols * photoWidthPx + (config.cols - 1) * gapPx;
    const contentHeightPx =
      config.rows * photoHeightPx + (config.rows - 1) * gapPx;

    const startXPx = (A4_PIXELS_W - contentWidthPx) / 2;
    const startYPx = (A4_PIXELS_H - contentHeightPx) / 2;

    const placements: LayoutPlacement[] = [];
    for (let row = 0; row < config.rows; row++) {
      for (let col = 0; col < config.cols; col++) {
        placements.push({
          type: layoutType,
          x: startXPx + col * (photoWidthPx + gapPx),
          y: startYPx + row * (photoHeightPx + gapPx),
          width: photoWidthPx,
          height: photoHeightPx,
        });
      }
    }

    return {
      placements,
      overCapacity: false,
      totalPlanned: config.rows * config.cols,
    };
  }

  const renderQueue: PhotoSizeKey[] = [];
  for (const type of MIX_QUEUE_ORDER) {
    const count = quantities[type] ?? 0;
    for (let i = 0; i < count; i++) renderQueue.push(type);
  }

  const marginPx = Math.round((MIX_MARGIN_MM / MM_TO_INCH) * DPI);
  const gapPx = Math.round((MIX_GAP_MM / MM_TO_INCH) * DPI);

  const placements: LayoutPlacement[] = [];
  let currentX = marginPx;
  let currentY = marginPx;
  let currentRowMaxHeight = 0;
  let overCapacity = false;

  for (const type of renderQueue) {
    const config = LAYOUT_CONFIG[type];
    const width = (config.photoWidthMM / MM_TO_INCH) * DPI;
    const height = (config.photoHeightMM / MM_TO_INCH) * DPI;

    if (currentX + width > A4_PIXELS_W - marginPx) {
      currentX = marginPx;
      currentY += currentRowMaxHeight + gapPx;
      currentRowMaxHeight = 0;
    }

    if (currentY + height > A4_PIXELS_H - marginPx) {
      overCapacity = true;
      break;
    }

    placements.push({ type, x: currentX, y: currentY, width, height });
    currentX += width + gapPx;
    currentRowMaxHeight = Math.max(currentRowMaxHeight, height);
  }

  return {
    placements,
    overCapacity,
    totalPlanned: renderQueue.length,
  };
}

export interface CropTransform {
  zoom: number;
  offsetX: number;
  offsetY: number;
}

export function renderCroppedPhoto(
  source: HTMLCanvasElement,
  targetWidth: number,
  targetHeight: number,
  crop: CropTransform,
  bgColor: string | null,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(targetWidth));
  canvas.height = Math.max(1, Math.round(targetHeight));
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  if (bgColor) {
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  const ratio = canvas.width / canvas.height;
  const imgRatio = source.width / Math.max(1, source.height);
  const zoom = Math.max(1, crop.zoom || 1);
  let drawW: number;
  let drawH: number;
  if (imgRatio > ratio) {
    drawH = canvas.height * zoom;
    drawW = drawH * imgRatio;
  } else {
    drawW = canvas.width * zoom;
    drawH = drawW / imgRatio;
  }
  const maxPanX = Math.max(0, (drawW - canvas.width) / 2);
  const maxPanY = Math.max(0, (drawH - canvas.height) / 2);
  const x =
    (canvas.width - drawW) / 2 +
    Math.max(-1, Math.min(1, crop.offsetX)) * maxPanX;
  const y =
    (canvas.height - drawH) / 2 +
    Math.max(-1, Math.min(1, crop.offsetY)) * maxPanY;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, x, y, drawW, drawH);
  return canvas;
}

export function renderA4Page(
  canvas: HTMLCanvasElement,
  source: HTMLCanvasElement,
  crop: CropTransform,
  bgColor: string | null,
  layoutType: LayoutType,
  colorMode: ColorMode,
  quantities: MixQuantities,
): { overCapacity: boolean } {
  canvas.width = A4_PIXELS_W;
  canvas.height = A4_PIXELS_H;

  const ctx = canvas.getContext('2d');
  if (!ctx) return { overCapacity: false };

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, A4_PIXELS_W, A4_PIXELS_H);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.strokeStyle = '#e5e7eb';
  ctx.lineWidth = 2;

  const { placements, overCapacity, totalPlanned } = getLayoutPlacements(
    layoutType,
    quantities,
  );
  const halfPhotos = Math.floor(totalPlanned / 2);

  const croppedCache = new Map<string, HTMLCanvasElement>();
  placements.forEach((placement, index) => {
    const cacheKey = `${Math.round(placement.width)}x${Math.round(placement.height)}`;
    let cropped = croppedCache.get(cacheKey);
    if (!cropped) {
      cropped = renderCroppedPhoto(
        source,
        placement.width,
        placement.height,
        crop,
        bgColor,
      );
      croppedCache.set(cacheKey, cropped);
    }
    const isBW =
      colorMode === 'bw' || (colorMode === 'half' && index >= halfPhotos);

    ctx.filter = isBW ? 'grayscale(100%)' : 'none';
    ctx.drawImage(cropped, placement.x, placement.y, placement.width, placement.height);
    ctx.filter = 'none';
    ctx.strokeRect(placement.x, placement.y, placement.width, placement.height);
  });

  return { overCapacity };
}
