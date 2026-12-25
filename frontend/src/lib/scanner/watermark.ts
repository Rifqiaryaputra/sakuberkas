import type { WatermarkPattern, WatermarkSettings } from './types';

export const DEFAULT_WATERMARK_TEXT = 'HANYA UNTUK VERIFIKASI';
export const DEFAULT_WATERMARK_OPACITY = 0.25;
export const MIN_WATERMARK_OPACITY = 0.1;
export const MAX_WATERMARK_OPACITY = 0.6;

export const WATERMARK_PATTERNS: Array<{ value: WatermarkPattern; label: string }> = [
  { value: 'single', label: 'Tunggal' },
  { value: 'repeat', label: 'Berulang' },
];

export function createDefaultWatermark(): WatermarkSettings {
  return {
    enabled: false,
    text: DEFAULT_WATERMARK_TEXT,
    pattern: 'single',
    opacity: DEFAULT_WATERMARK_OPACITY,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Menggambar watermark langsung di atas kanvas hasil scan (setelah filter).
 * Tidak mengubah kanvas bila watermark nonaktif atau teks kosong.
 */
export function drawWatermarkOnCanvas(
  canvas: HTMLCanvasElement,
  watermark?: WatermarkSettings | null,
): HTMLCanvasElement {
  if (!watermark?.enabled) return canvas;

  const text = watermark.text.trim();
  if (!text) return canvas;

  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const width = canvas.width;
  const height = canvas.height;
  if (width < 2 || height < 2) return canvas;

  const opacity = clamp(
    Number.isFinite(watermark.opacity) ? watermark.opacity : DEFAULT_WATERMARK_OPACITY,
    MIN_WATERMARK_OPACITY,
    MAX_WATERMARK_OPACITY,
  );
  const fontFamily = 'Inter, system-ui, -apple-system, "Segoe UI", sans-serif';
  const diagonal = Math.hypot(width, height);
  const maxTextWidth = Math.min(width * 0.92, diagonal * 0.65);

  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (watermark.pattern === 'repeat') {
    let fontSize = Math.max(11, Math.round(Math.min(width, height) * 0.055));
    ctx.font = `700 ${fontSize}px ${fontFamily}`;
    let textWidth = ctx.measureText(text).width;
    if (textWidth > maxTextWidth) {
      fontSize = Math.max(10, Math.floor(fontSize * (maxTextWidth / textWidth)));
      ctx.font = `700 ${fontSize}px ${fontFamily}`;
      textWidth = ctx.measureText(text).width;
    }
    const stepX = Math.max(textWidth + fontSize * 1.6, fontSize * 6);
    const stepY = Math.max(fontSize * 3.2, 28, Math.round(textWidth * 0.16));

    ctx.translate(width / 2, height / 2);
    ctx.rotate((-30 * Math.PI) / 180);

    const span = diagonal;
    let row = 0;
    for (let y = -span; y <= span; y += stepY) {
      const offset = row % 2 === 0 ? 0 : stepX / 2;
      for (let x = -span - stepX + offset; x <= span + stepX; x += stepX) {
        ctx.fillText(text, x, y);
      }
      row += 1;
    }
  } else {
    let fontSize = Math.max(14, Math.round(Math.min(width, height) * 0.085));
    ctx.font = `700 ${fontSize}px ${fontFamily}`;
    const measured = ctx.measureText(text).width;
    if (measured > maxTextWidth) {
      fontSize = Math.max(14, Math.floor(fontSize * (maxTextWidth / measured)));
      ctx.font = `700 ${fontSize}px ${fontFamily}`;
    }

    ctx.translate(width / 2, height / 2);
    ctx.rotate((-30 * Math.PI) / 180);
    ctx.fillText(text, 0, 0);
  }

  ctx.restore();
  return canvas;
}
