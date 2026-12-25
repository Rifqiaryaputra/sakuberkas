import { computeConvexHull, orderQuadPoints, polygonArea } from './geometry';
import type { Point, Quad } from './types';

/**
 * Morphological Closing (Dilate -> Erode) separable cepat untuk menutup lubang
 * teks, logo gelap, dan QR code di dalam dokumen/kartu.
 */
export function morphCloseMask(
  srcMask: Uint8Array,
  w: number,
  h: number,
  r: number,
): Uint8Array {
  const total = w * h;
  const dilH = new Uint8Array(total);
  const dilV = new Uint8Array(total);
  const eroH = new Uint8Array(total);
  const out = new Uint8Array(total);

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w - 1, x + r);
      let hit = 0;
      for (let nx = x0; nx <= x1; nx++) {
        if (srcMask[row + nx]) {
          hit = 1;
          break;
        }
      }
      dilH[row + x] = hit;
    }
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r);
      const y1 = Math.min(h - 1, y + r);
      let hit = 0;
      for (let ny = y0; ny <= y1; ny++) {
        if (dilH[ny * w + x]) {
          hit = 1;
          break;
        }
      }
      dilV[y * w + x] = hit;
    }
  }
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w - 1, x + r);
      let all = 1;
      for (let nx = x0; nx <= x1; nx++) {
        if (!dilV[row + nx]) {
          all = 0;
          break;
        }
      }
      eroH[row + x] = all;
    }
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r);
      const y1 = Math.min(h - 1, y + r);
      let all = 1;
      for (let ny = y0; ny <= y1; ny++) {
        if (!eroH[ny * w + x]) {
          all = 0;
          break;
        }
      }
      out[y * w + x] = all;
    }
  }
  return out;
}

/**
 * Otsu Thresholding untuk memisahkan dokumen dari meja secara adaptif.
 */
export function computeOtsu(
  hist: Uint32Array | number[],
  total: number,
): { threshold: number; separation: number } {
  let sumAll = 0;
  for (let t = 0; t < 256; t++) sumAll += t * hist[t];

  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let threshold = 115;
  let bestMeanB = 0;
  let bestMeanF = 0;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;

    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sumAll - sumB) / wF;
    const diff = mB - mF;
    const betweenVar = wB * wF * diff * diff;
    if (betweenVar > maxVar) {
      maxVar = betweenVar;
      threshold = t;
      bestMeanB = mB;
      bestMeanF = mF;
    }
  }
  return { threshold, separation: bestMeanF - bestMeanB };
}

/**
 * Mengekstrak segiempat dokumen terbaik beserta skor kepercayaan dari masker biner.
 */
export function extractQuadFromMask(
  rawMask: Uint8Array,
  w: number,
  h: number,
): { score: number; quad: Quad } | null {
  const total = w * h;
  const mask = morphCloseMask(rawMask, w, h, 3);
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);

  const minArea = total * 0.055;
  const maxArea = total * 0.94;
  const framePerimeter = 2 * (w + h);

  let bestPixels: Point[] | null = null;
  let bestArea = 0;

  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const startIdx = row + x;
      if (!mask[startIdx] || visited[startIdx]) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = startIdx;
      visited[startIdx] = 1;

      let area = 0;
      let borderTouches = 0;
      const boundary: Point[] = [];

      while (head < tail) {
        const curr = queue[head++];
        area++;
        const cx = curr % w;
        const cy = (curr - cx) / w;

        if (cx <= 1 || cx >= w - 2 || cy <= 1 || cy >= h - 2) {
          borderTouches++;
        }

        let isEdge = false;
        if (cx > 0) {
          const n = curr - 1;
          if (mask[n]) {
            if (!visited[n]) {
              visited[n] = 1;
              queue[tail++] = n;
            }
          } else isEdge = true;
        } else isEdge = true;

        if (cx < w - 1) {
          const n = curr + 1;
          if (mask[n]) {
            if (!visited[n]) {
              visited[n] = 1;
              queue[tail++] = n;
            }
          } else isEdge = true;
        } else isEdge = true;

        if (cy > 0) {
          const n = curr - w;
          if (mask[n]) {
            if (!visited[n]) {
              visited[n] = 1;
              queue[tail++] = n;
            }
          } else isEdge = true;
        } else isEdge = true;

        if (cy < h - 1) {
          const n = curr + w;
          if (mask[n]) {
            if (!visited[n]) {
              visited[n] = 1;
              queue[tail++] = n;
            }
          } else isEdge = true;
        } else isEdge = true;

        if (isEdge) boundary.push({ x: cx, y: cy });
      }

      if (area >= minArea && area <= maxArea && borderTouches < framePerimeter * 0.76) {
        if (area > bestArea) {
          bestArea = area;
          bestPixels = boundary;
        }
      }
    }
  }

  if (!bestPixels || bestPixels.length < 14) return null;

  const hull = computeConvexHull(bestPixels);
  if (hull.length < 4) return null;

  const idx = [0, 0, 0, 0];
  let minSum = Infinity;
  let maxSum = -Infinity;
  let minDiff = Infinity;
  let maxDiff = -Infinity;
  for (let i = 0; i < hull.length; i++) {
    const s = hull[i].x + hull[i].y;
    const d = hull[i].x - hull[i].y;
    if (s < minSum) {
      minSum = s;
      idx[0] = i;
    }
    if (d > maxDiff) {
      maxDiff = d;
      idx[1] = i;
    }
    if (s > maxSum) {
      maxSum = s;
      idx[2] = i;
    }
    if (d < minDiff) {
      minDiff = d;
      idx[3] = i;
    }
  }

  const m = hull.length;
  for (let pass = 0; pass < 2; pass++) {
    for (let k = 0; k < 4; k++) {
      let bestK = idx[k];
      let bestA = polygonArea([hull[idx[0]], hull[idx[1]], hull[idx[2]], hull[idx[3]]]);
      for (let cand = 0; cand < m; cand++) {
        if (
          cand === idx[(k + 1) % 4] ||
          cand === idx[(k + 2) % 4] ||
          cand === idx[(k + 3) % 4]
        ) {
          continue;
        }
        const testQuad = [hull[idx[0]], hull[idx[1]], hull[idx[2]], hull[idx[3]]];
        testQuad[k] = hull[cand];
        const a = polygonArea(testQuad);
        if (a > bestA) {
          bestA = a;
          bestK = cand;
        }
      }
      idx[k] = bestK;
    }
  }

  const rawQuad = orderQuadPoints([
    hull[idx[0]],
    hull[idx[1]],
    hull[idx[2]],
    hull[idx[3]],
  ]);

  const quadArea = polygonArea(rawQuad);
  if (quadArea < total * 0.065) return null;

  const solidity = Math.min(1, bestArea / quadArea);
  if (solidity < 0.62) return null;

  const minSide = Math.min(w, h) * 0.13;
  let angleErrSum = 0;
  for (let i = 0; i < 4; i++) {
    const prev = rawQuad[(i + 3) % 4];
    const curr = rawQuad[i];
    const next = rawQuad[(i + 1) % 4];
    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);
    if (len1 < minSide || len2 < minSide) return null;

    const cosA = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (len1 * len2)));
    const deg = Math.acos(cosA) * (180 / Math.PI);
    if (deg < 40 || deg > 140) return null;
    angleErrSum += Math.abs(deg - 90);
  }

  const angleScore = Math.max(0, 1 - angleErrSum / 4 / 50);
  const score = solidity * 0.6 + angleScore * 0.4;

  return {
    score,
    quad: rawQuad.map((p) => ({
      x: Math.max(0, Math.min(1, p.x / (w - 1))),
      y: Math.max(0, Math.min(1, p.y / (h - 1))),
    })) as Quad,
  };
}

/**
 * Deteksi 4 sudut dokumen/kartu Dual-Strategy:
 * 1) Kontras warna terhadap latar meja
 * 2) Kecerahan HSV-Value tanpa penalti saturasi
 */
export function detectDocumentQuad(imgData: ImageData, w: number, h: number): Quad | null {
  const data = imgData.data;
  const total = w * h;

  const borderSamples: Array<{ lum: number; r: number; g: number; b: number }> = [];
  let whiteBorderCount = 0;

  const pushBorderSample = (p: number) => {
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    const lum = (r * 77 + g * 150 + b * 29) >> 8;
    const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
    const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
    if (lum >= 190 && maxC - minC <= 38) {
      whiteBorderCount++;
    }
    borderSamples.push({ lum, r, g, b });
  };

  for (let x = 0; x < w; x += 2) {
    for (const y of [0, 1, h - 2, h - 1]) {
      pushBorderSample((y * w + x) * 4);
    }
  }
  for (let y = 2; y < h - 2; y += 2) {
    for (const x of [0, 1, w - 2, w - 1]) {
      pushBorderSample((y * w + x) * 4);
    }
  }

  if (borderSamples.length > 0 && whiteBorderCount / borderSamples.length >= 0.68) {
    return null;
  }

  borderSamples.sort((a, b) => a.lum - b.lum);
  const mid = Math.floor(borderSamples.length * 0.42);
  const winStart = Math.max(0, mid - 10);
  const winEnd = Math.min(borderSamples.length - 1, mid + 10);
  let bgR = 0;
  let bgG = 0;
  let bgB = 0;
  let bgCnt = 0;
  for (let i = winStart; i <= winEnd; i++) {
    bgR += borderSamples[i].r;
    bgG += borderSamples[i].g;
    bgB += borderSamples[i].b;
    bgCnt++;
  }
  bgR /= Math.max(1, bgCnt);
  bgG /= Math.max(1, bgCnt);
  bgB /= Math.max(1, bgCnt);

  const bgLum = (bgR * 77 + bgG * 150 + bgB * 29) / 256;
  const bgSat = Math.max(bgR, bgG, bgB) - Math.min(bgR, bgG, bgB);
  const isLightNeutralBg = bgLum >= 155 && bgSat <= 38;

  const distMap = new Uint8Array(total);
  const valMap = new Uint8Array(total);
  const distHist = new Uint32Array(256);
  const valHist = new Uint32Array(256);

  for (let i = 0, p = 0; i < total; i++, p += 4) {
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];

    const v = r > g ? (r > b ? r : b) : g > b ? g : b;
    const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
    const sat = v - minC;

    let d = 0;
    if (!(isLightNeutralBg && v < bgLum - 18 && sat < 48)) {
      const dr = r - bgR;
      const dg = g - bgG;
      const db = b - bgB;
      d = Math.min(255, Math.round(Math.sqrt(dr * dr + dg * dg + db * db) * 0.65));
    }
    distMap[i] = d;
    distHist[d]++;

    valMap[i] = v;
    valHist[v]++;
  }

  let bestResult: { score: number; quad: Quad } | null = null;

  if (!(bgLum >= 185 && bgSat <= 35)) {
    const otsuDist = computeOtsu(distHist, total);
    if (otsuDist.separation >= 22) {
      const tDist = Math.max(26, Math.min(180, otsuDist.threshold));
      const maskDist = new Uint8Array(total);
      for (let i = 0; i < total; i++) maskDist[i] = distMap[i] >= tDist ? 1 : 0;
      const resDist = extractQuadFromMask(maskDist, w, h);
      if (resDist) bestResult = resDist;
    }
  }

  const otsuVal = computeOtsu(valHist, total);
  if (otsuVal.separation >= 24) {
    const tVal = Math.max(75, Math.min(215, otsuVal.threshold));
    const maskVal = new Uint8Array(total);
    for (let i = 0; i < total; i++) maskVal[i] = valMap[i] >= tVal ? 1 : 0;
    const resVal = extractQuadFromMask(maskVal, w, h);
    if (resVal && (!bestResult || resVal.score > bestResult.score + 0.02)) {
      bestResult = resVal;
    }
  }

  return bestResult ? bestResult.quad : null;
}

export function createRotatedSourceCanvas(
  img: HTMLImageElement,
  rotation = 0,
  maxDim = 2000,
): HTMLCanvasElement {
  const rot = ((rotation % 360) + 360) % 360;
  const swap = rot === 90 || rot === 270;
  const rawW = swap ? img.naturalHeight : img.naturalWidth;
  const rawH = swap ? img.naturalWidth : img.naturalHeight;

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
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();
  return canvas;
}

export function detectPaperOnImage(img: HTMLImageElement, rotation = 0): Quad | null {
  const smallCanvas = createRotatedSourceCanvas(img, rotation, 220);
  const ctx = smallCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const imgData = ctx.getImageData(0, 0, smallCanvas.width, smallCanvas.height);
  return detectDocumentQuad(imgData, smallCanvas.width, smallCanvas.height);
}

export function loadImageFromSrc(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}
