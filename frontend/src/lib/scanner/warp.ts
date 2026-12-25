import { orderQuadPoints } from './geometry';
import type { Point, Quad } from './types';

export function solveLinearSystem(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let row = col + 1; row < n; row++) {
      const v = Math.abs(M[row][col]);
      if (v > maxVal) {
        maxVal = v;
        pivotRow = row;
      }
    }
    if (maxVal < 1e-10) return null;
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivot = M[col][col];
    for (let j = col; j <= n; j++) M[col][j] /= pivot;

    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = M[row][col];
      if (factor === 0) continue;
      for (let j = col; j <= n; j++) {
        M[row][j] -= factor * M[col][j];
      }
    }
  }
  return M.map((row) => row[n]);
}

export function computeHomography(
  srcPts: Point[],
  dstPts: Point[],
): number[] | null {
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const x = srcPts[i].x;
    const y = srcPts[i].y;
    const u = dstPts[i].x;
    const v = dstPts[i].y;
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const h = solveLinearSystem(A, b);
  if (!h) return null;
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

/**
 * Memotong dan meluruskan area kertas berdasarkan 4 titik sudut terdeteksi
 * menggunakan Inverse Homography + Bilinear Interpolation.
 */
export function warpDocumentCanvas(
  srcCanvas: HTMLCanvasElement,
  quad: Point[] | Quad,
  maxDim = 1800,
): HTMLCanvasElement {
  const sw = srcCanvas.width;
  const sh = srcCanvas.height;
  const ordered = orderQuadPoints(quad);

  const s0 = { x: ordered[0].x * (sw - 1), y: ordered[0].y * (sh - 1) };
  const s1 = { x: ordered[1].x * (sw - 1), y: ordered[1].y * (sh - 1) };
  const s2 = { x: ordered[2].x * (sw - 1), y: ordered[2].y * (sh - 1) };
  const s3 = { x: ordered[3].x * (sw - 1), y: ordered[3].y * (sh - 1) };

  const wTop = Math.hypot(s1.x - s0.x, s1.y - s0.y);
  const wBot = Math.hypot(s2.x - s3.x, s2.y - s3.y);
  const hLeft = Math.hypot(s3.x - s0.x, s3.y - s0.y);
  const hRight = Math.hypot(s2.x - s1.x, s2.y - s1.y);

  let outW = Math.max(40, Math.round(Math.max(wTop, wBot)));
  let outH = Math.max(40, Math.round(Math.max(hLeft, hRight)));

  const scale = Math.min(1, maxDim / Math.max(outW, outH));
  outW = Math.max(40, Math.round(outW * scale));
  outH = Math.max(40, Math.round(outH * scale));

  const dstPts = [
    { x: 0, y: 0 },
    { x: outW - 1, y: 0 },
    { x: outW - 1, y: outH - 1 },
    { x: 0, y: outH - 1 },
  ];

  const H = computeHomography(dstPts, [s0, s1, s2, s3]);
  if (!H) return srcCanvas;

  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
  if (!srcCtx) return srcCanvas;
  const srcData = srcCtx.getImageData(0, 0, sw, sh).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d', { willReadFrequently: true });
  if (!outCtx) return srcCanvas;
  const outImg = outCtx.createImageData(outW, outH);
  const dstData = outImg.data;

  const h0 = H[0];
  const h1 = H[1];
  const h2 = H[2];
  const h3 = H[3];
  const h4 = H[4];
  const h5 = H[5];
  const h6 = H[6];
  const h7 = H[7];
  const maxX = sw - 2;
  const maxY = sh - 2;

  for (let dy = 0; dy < outH; dy++) {
    const rowOff = dy * outW * 4;
    const a1 = h1 * dy + h2;
    const a4 = h4 * dy + h5;
    const a7 = h7 * dy + 1;

    for (let dx = 0; dx < outW; dx++) {
      const denom = h6 * dx + a7;
      const sx = (h0 * dx + a1) / denom;
      const sy = (h3 * dx + a4) / denom;
      const o = rowOff + dx * 4;

      if (sx >= 0 && sx <= maxX && sy >= 0 && sy <= maxY) {
        const x0 = sx | 0;
        const y0 = sy | 0;
        const fx = sx - x0;
        const fy = sy - y0;
        const w00 = (1 - fx) * (1 - fy);
        const w10 = fx * (1 - fy);
        const w01 = (1 - fx) * fy;
        const w11 = fx * fy;

        const i00 = (y0 * sw + x0) * 4;
        const i10 = i00 + 4;
        const i01 = i00 + sw * 4;
        const i11 = i01 + 4;

        dstData[o] =
          srcData[i00] * w00 +
          srcData[i10] * w10 +
          srcData[i01] * w01 +
          srcData[i11] * w11;
        dstData[o + 1] =
          srcData[i00 + 1] * w00 +
          srcData[i10 + 1] * w10 +
          srcData[i01 + 1] * w01 +
          srcData[i11 + 1] * w11;
        dstData[o + 2] =
          srcData[i00 + 2] * w00 +
          srcData[i10 + 2] * w10 +
          srcData[i01 + 2] * w01 +
          srcData[i11 + 2] * w11;
        dstData[o + 3] = 255;
      } else {
        const cx = sx < 0 ? 0 : sx >= sw ? sw - 1 : sx | 0;
        const cy = sy < 0 ? 0 : sy >= sh ? sh - 1 : sy | 0;
        const idx = (cy * sw + cx) * 4;
        dstData[o] = srcData[idx];
        dstData[o + 1] = srcData[idx + 1];
        dstData[o + 2] = srcData[idx + 2];
        dstData[o + 3] = 255;
      }
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return outCanvas;
}
