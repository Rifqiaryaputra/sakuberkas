import type { ScanFilter } from './types';

/**
 * Estimasi bidang pencahayaan lokal pada permukaan kertas menggunakan
 * Morphological Closing (Dilate -> Erode) untuk menghapus bayangan secara merata.
 */
export function estimatePaperIllumination(srcCanvas: HTMLCanvasElement): Uint8ClampedArray {
  const sw = srcCanvas.width;
  const sh = srcCanvas.height;
  const scale = Math.min(1, 160 / Math.max(sw, sh));
  const bw = Math.max(20, Math.round(sw * scale));
  const bh = Math.max(20, Math.round(sh * scale));

  const smallCanvas = document.createElement('canvas');
  smallCanvas.width = bw;
  smallCanvas.height = bh;
  const sCtx = smallCanvas.getContext('2d', { willReadFrequently: true });
  if (!sCtx) return new Uint8ClampedArray(sw * sh * 4);

  sCtx.drawImage(srcCanvas, 0, 0, bw, bh);

  const imgData = sCtx.getImageData(0, 0, bw, bh);
  const src = imgData.data;
  const len = bw * bh * 4;

  const pre = new Uint8ClampedArray(len);
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let cnt = 0;
      const y0 = Math.max(0, y - 1);
      const y1 = Math.min(bh - 1, y + 1);
      const x0 = Math.max(0, x - 1);
      const x1 = Math.min(bw - 1, x + 1);
      for (let ny = y0; ny <= y1; ny++) {
        const row = ny * bw;
        for (let nx = x0; nx <= x1; nx++) {
          const idx = (row + nx) * 4;
          sr += src[idx];
          sg += src[idx + 1];
          sb += src[idx + 2];
          cnt++;
        }
      }
      const o = (y * bw + x) * 4;
      pre[o] = sr / cnt;
      pre[o + 1] = sg / cnt;
      pre[o + 2] = sb / cnt;
      pre[o + 3] = 255;
    }
  }

  const r = Math.max(5, Math.min(10, Math.round(Math.min(bw, bh) * 0.065)));

  const dilH = new Uint8ClampedArray(len);
  for (let y = 0; y < bh; y++) {
    const row = y * bw;
    for (let x = 0; x < bw; x++) {
      let mr = 0;
      let mg = 0;
      let mb = 0;
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(bw - 1, x + r);
      for (let nx = x0; nx <= x1; nx++) {
        const idx = (row + nx) * 4;
        if (pre[idx] > mr) mr = pre[idx];
        if (pre[idx + 1] > mg) mg = pre[idx + 1];
        if (pre[idx + 2] > mb) mb = pre[idx + 2];
      }
      const o = (row + x) * 4;
      dilH[o] = mr;
      dilH[o + 1] = mg;
      dilH[o + 2] = mb;
      dilH[o + 3] = 255;
    }
  }
  const dilV = new Uint8ClampedArray(len);
  for (let x = 0; x < bw; x++) {
    for (let y = 0; y < bh; y++) {
      let mr = 0;
      let mg = 0;
      let mb = 0;
      const y0 = Math.max(0, y - r);
      const y1 = Math.min(bh - 1, y + r);
      for (let ny = y0; ny <= y1; ny++) {
        const idx = (ny * bw + x) * 4;
        if (dilH[idx] > mr) mr = dilH[idx];
        if (dilH[idx + 1] > mg) mg = dilH[idx + 1];
        if (dilH[idx + 2] > mb) mb = dilH[idx + 2];
      }
      const o = (y * bw + x) * 4;
      dilV[o] = mr;
      dilV[o + 1] = mg;
      dilV[o + 2] = mb;
      dilV[o + 3] = 255;
    }
  }

  const eroH = new Uint8ClampedArray(len);
  for (let y = 0; y < bh; y++) {
    const row = y * bw;
    for (let x = 0; x < bw; x++) {
      let mr = 255;
      let mg = 255;
      let mb = 255;
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(bw - 1, x + r);
      for (let nx = x0; nx <= x1; nx++) {
        const idx = (row + nx) * 4;
        if (dilV[idx] < mr) mr = dilV[idx];
        if (dilV[idx + 1] < mg) mg = dilV[idx + 1];
        if (dilV[idx + 2] < mb) mb = dilV[idx + 2];
      }
      const o = (row + x) * 4;
      eroH[o] = mr;
      eroH[o + 1] = mg;
      eroH[o + 2] = mb;
      eroH[o + 3] = 255;
    }
  }
  const closed = new Uint8ClampedArray(len);
  for (let x = 0; x < bw; x++) {
    for (let y = 0; y < bh; y++) {
      let mr = 255;
      let mg = 255;
      let mb = 255;
      const y0 = Math.max(0, y - r);
      const y1 = Math.min(bh - 1, y + r);
      for (let ny = y0; ny <= y1; ny++) {
        const idx = (ny * bw + x) * 4;
        if (eroH[idx] < mr) mr = eroH[idx];
        if (eroH[idx + 1] < mg) mg = eroH[idx + 1];
        if (eroH[idx + 2] < mb) mb = eroH[idx + 2];
      }
      const o = (y * bw + x) * 4;
      closed[o] = mr;
      closed[o + 1] = mg;
      closed[o + 2] = mb;
      closed[o + 3] = 255;
    }
  }

  const rBlur = 2;
  const blurH = new Uint8ClampedArray(len);
  for (let y = 0; y < bh; y++) {
    const row = y * bw;
    for (let x = 0; x < bw; x++) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      const x0 = Math.max(0, x - rBlur);
      const x1 = Math.min(bw - 1, x + rBlur);
      const cnt = x1 - x0 + 1;
      for (let nx = x0; nx <= x1; nx++) {
        const idx = (row + nx) * 4;
        sr += closed[idx];
        sg += closed[idx + 1];
        sb += closed[idx + 2];
      }
      const o = (row + x) * 4;
      blurH[o] = sr / cnt;
      blurH[o + 1] = sg / cnt;
      blurH[o + 2] = sb / cnt;
      blurH[o + 3] = 255;
    }
  }
  const smooth = new Uint8ClampedArray(len);
  for (let x = 0; x < bw; x++) {
    for (let y = 0; y < bh; y++) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      const y0 = Math.max(0, y - rBlur);
      const y1 = Math.min(bh - 1, y + rBlur);
      const cnt = y1 - y0 + 1;
      for (let ny = y0; ny <= y1; ny++) {
        const idx = (ny * bw + x) * 4;
        sr += blurH[idx];
        sg += blurH[idx + 1];
        sb += blurH[idx + 2];
      }
      const o = (y * bw + x) * 4;
      smooth[o] = sr / cnt;
      smooth[o + 1] = sg / cnt;
      smooth[o + 2] = sb / cnt;
      smooth[o + 3] = 255;
    }
  }

  imgData.data.set(smooth);
  sCtx.putImageData(imgData, 0, 0);

  const fullBg = document.createElement('canvas');
  fullBg.width = sw;
  fullBg.height = sh;
  const fCtx = fullBg.getContext('2d', { willReadFrequently: true });
  if (!fCtx) return new Uint8ClampedArray(sw * sh * 4);
  fCtx.imageSmoothingEnabled = true;
  fCtx.imageSmoothingQuality = 'high';
  fCtx.drawImage(smallCanvas, 0, 0, sw, sh);
  return fCtx.getImageData(0, 0, sw, sh).data;
}

export function buildDocumentCurveLUT(
  blackClip: number,
  whiteClip: number,
  gamma: number,
): Uint8Array {
  const lut = new Uint8Array(256);
  const span = Math.max(10, whiteClip - blackClip);
  for (let i = 0; i < 256; i++) {
    if (i <= blackClip) lut[i] = 0;
    else if (i >= whiteClip) lut[i] = 255;
    else lut[i] = Math.round(Math.pow((i - blackClip) / span, gamma) * 255);
  }
  return lut;
}

/**
 * Penajaman Unsharp Mask ringan agar huruf kecil, garis tabel, dan QR code tampak tajam.
 */
export function applyLightSharpen(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  amount = 0.42,
): void {
  const copy = new Uint8ClampedArray(data);
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const o = (row + x) * 4;
      const up = o - w * 4;
      const dn = o + w * 4;
      const lt = o - 4;
      const rt = o + 4;

      for (let c = 0; c < 3; c++) {
        const center = copy[o + c];
        const avg = (copy[up + c] + copy[dn + c] + copy[lt + c] + copy[rt + c]) * 0.25;
        const val = center + (center - avg) * amount;
        data[o + c] = val < 0 ? 0 : val > 255 ? 255 : val;
      }
    }
  }
}

/**
 * Filter Otomatis Penuh (Auto-Leveling & Shadow Removal tanpa pengaturan manual):
 * - Asli: hasil potong kertas natural
 * - Ditingkatkan: kertas putih bersih tanpa bayangan + warna tetap hidup + tajam
 * - H&P: hitam putih bersih bebas bercak bayangan + teks & garis sangat tajam
 */
export function applyScanFilter(
  canvas: HTMLCanvasElement,
  filter: ScanFilter = 'original',
): HTMLCanvasElement {
  if (filter === 'original') return canvas;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;
  const w = canvas.width;
  const h = canvas.height;
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  const bgData = estimatePaperIllumination(canvas);
  const totalPixels = w * h;
  const isBW = filter === 'bw';

  const normBuf = new Uint8Array(data.length);
  const lumHist = new Uint32Array(256);

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lr = bgData[i] > 52 ? bgData[i] : 52;
    const lg = bgData[i + 1] > 52 ? bgData[i + 1] : 52;
    const lb = bgData[i + 2] > 52 ? bgData[i + 2] : 52;

    let cr = (r * 255) / lr;
    let cg = (g * 255) / lg;
    let cb = (b * 255) / lb;
    if (cr > 255) cr = 255;
    if (cg > 255) cg = 255;
    if (cb > 255) cb = 255;

    if (isBW) {
      const lum = (cr * 77 + cg * 150 + cb * 29) >> 8;
      normBuf[i] = lum;
      lumHist[lum]++;
    } else {
      const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
      const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
      const sat = maxC - minC;

      let nr = cr;
      let ng = cg;
      let nb = cb;
      if (sat > 16) {
        const bgVal = Math.max(lr, lg, lb);
        const gain = Math.min(1.65, 246 / bgVal);
        const vr = Math.min(255, r * gain);
        const vg = Math.min(255, g * gain);
        const vb = Math.min(255, b * gain);
        const satWeight = Math.min(1, (sat - 16) / 36);
        nr = cr * (1 - satWeight) + vr * satWeight;
        ng = cg * (1 - satWeight) + vg * satWeight;
        nb = cb * (1 - satWeight) + vb * satWeight;
      }

      const rr = nr | 0;
      const gg = ng | 0;
      const bb = nb | 0;
      normBuf[i] = rr;
      normBuf[i + 1] = gg;
      normBuf[i + 2] = bb;
      const lum = (rr * 77 + gg * 150 + bb * 29) >> 8;
      lumHist[lum]++;
    }
  }

  const lowTarget = Math.floor(totalPixels * 0.012);
  const paperTarget = Math.floor(totalPixels * 0.84);
  let acc = 0;
  let pLow = 30;
  let pPaper = 242;
  let gotLow = false;
  for (let t = 0; t < 256; t++) {
    acc += lumHist[t];
    if (!gotLow && acc >= lowTarget) {
      pLow = t;
      gotLow = true;
    }
    if (acc >= paperTarget) {
      pPaper = t;
      break;
    }
  }

  if (isBW) {
    const whiteClip = Math.max(208, Math.min(234, pPaper - 12));
    const blackClip = Math.max(36, Math.min(92, Math.round(pLow + 20)));
    const lut = buildDocumentCurveLUT(blackClip, whiteClip, 1.72);

    for (let i = 0; i < data.length; i += 4) {
      const v = lut[normBuf[i]];
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
    }
    applyLightSharpen(data, w, h, 0.48);
  } else {
    const whiteClip = Math.max(222, Math.min(242, pPaper - 7));
    const blackClip = Math.max(12, Math.min(46, Math.round(pLow * 0.58)));
    const lut = buildDocumentCurveLUT(blackClip, whiteClip, 1.36);

    for (let i = 0; i < data.length; i += 4) {
      let r = lut[normBuf[i]];
      let g = lut[normBuf[i + 1]];
      let b = lut[normBuf[i + 2]];

      const gray = (r * 77 + g * 150 + b * 29) >> 8;
      if (gray < 236) {
        r = gray + (r - gray) * 1.18;
        g = gray + (g - gray) * 1.18;
        b = gray + (b - gray) * 1.18;
      }

      data[i] = r < 0 ? 0 : r > 255 ? 255 : r;
      data[i + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
      data[i + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
    }
    applyLightSharpen(data, w, h, 0.4);
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}
