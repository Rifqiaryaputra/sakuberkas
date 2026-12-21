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

function getCropRect(
  imageWidth: number,
  imageHeight: number,
  targetRatio: number,
): { sx: number; sy: number; sw: number; sh: number } {
  const imageRatio = imageWidth / imageHeight;
  if (imageRatio > targetRatio) {
    const sh = imageHeight;
    const sw = sh * targetRatio;
    return { sx: (imageWidth - sw) / 2, sy: 0, sw, sh };
  }

  const sw = imageWidth;
  const sh = sw / targetRatio;
  return { sx: 0, sy: (imageHeight - sh) / 2, sw, sh };
}

export function renderA4Page(
  canvas: HTMLCanvasElement,
  photo: HTMLCanvasElement,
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

  placements.forEach((placement, index) => {
    const config = LAYOUT_CONFIG[placement.type];
    const crop = getCropRect(photo.width, photo.height, config.targetRatio);
    const isBW =
      colorMode === 'bw' || (colorMode === 'half' && index >= halfPhotos);

    ctx.filter = isBW ? 'grayscale(100%)' : 'none';
    ctx.drawImage(
      photo,
      crop.sx,
      crop.sy,
      crop.sw,
      crop.sh,
      placement.x,
      placement.y,
      placement.width,
      placement.height,
    );
    ctx.filter = 'none';
    ctx.strokeRect(
      placement.x,
      placement.y,
      placement.width,
      placement.height,
    );
  });

  return { overCapacity };
}

export function renderCompositeOnSolidBackground(
  foreground: HTMLCanvasElement,
  color: string,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = foreground.width;
  canvas.height = foreground.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = color;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(foreground, 0, 0);
  return canvas;
}
