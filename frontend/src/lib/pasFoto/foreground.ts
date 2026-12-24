export interface BackgroundInfo {
  r: number;
  g: number;
  b: number;
  isUniformStudioBg: boolean;
}

interface ColorSample {
  r: number;
  g: number;
  b: number;
}

// Estimate the original backdrop color from border patches (top, left, right).
export function estimateOriginalBackgroundColor(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): BackgroundInfo {
  const samples: ColorSample[] = [];
  const patch = Math.max(4, Math.floor(Math.min(width, height) * 0.04));

  const sampleRect = (startX: number, startY: number) => {
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let count = 0;
    for (let y = startY; y < startY + patch && y < height; y++) {
      for (let x = startX; x < startX + patch && x < width; x++) {
        if (x < 0 || y < 0) continue;
        const idx = (y * width + x) * 4;
        rSum += data[idx];
        gSum += data[idx + 1];
        bSum += data[idx + 2];
        count++;
      }
    }
    if (count > 0) {
      samples.push({ r: rSum / count, g: gSum / count, b: bSum / count });
    }
  };

  sampleRect(2, 2);
  sampleRect(width - patch - 2, 2);
  sampleRect(Math.floor(width / 2 - patch / 2), 2);
  sampleRect(2, Math.floor(height * 0.35));
  sampleRect(width - patch - 2, Math.floor(height * 0.35));

  if (samples.length === 0) {
    return { r: 255, g: 255, b: 255, isUniformStudioBg: false };
  }

  let bestCluster: ColorSample[] = [];
  for (let i = 0; i < samples.length; i++) {
    const cluster = [samples[i]];
    for (let j = 0; j < samples.length; j++) {
      if (i === j) continue;
      const dist = Math.hypot(
        samples[i].r - samples[j].r,
        samples[i].g - samples[j].g,
        samples[i].b - samples[j].b,
      );
      if (dist < 42) cluster.push(samples[j]);
    }
    if (cluster.length > bestCluster.length) bestCluster = cluster;
  }

  if (bestCluster.length >= 2) {
    const avg = bestCluster.reduce(
      (acc, sample) => ({
        r: acc.r + sample.r,
        g: acc.g + sample.g,
        b: acc.b + sample.b,
      }),
      { r: 0, g: 0, b: 0 },
    );
    return {
      r: Math.round(avg.r / bestCluster.length),
      g: Math.round(avg.g / bestCluster.length),
      b: Math.round(avg.b / bestCluster.length),
      isUniformStudioBg: true,
    };
  }

  const first = samples[0];
  const second = samples[1] ?? samples[0];
  return {
    r: Math.round((first.r + second.r) / 2),
    g: Math.round((first.g + second.g) / 2),
    b: Math.round((first.b + second.b) / 2),
    isUniformStudioBg: false,
  };
}

export function resampleAlpha(
  source: Float32Array,
  srcWidth: number,
  srcHeight: number,
  dstWidth: number,
  dstHeight: number,
): Float32Array {
  if (srcWidth === dstWidth && srcHeight === dstHeight) {
    return new Float32Array(source);
  }

  const output = new Float32Array(dstWidth * dstHeight);
  const scaleX = srcWidth / dstWidth;
  const scaleY = srcHeight / dstHeight;
  const maxX = srcWidth - 1;
  const maxY = srcHeight - 1;

  for (let y = 0; y < dstHeight; y++) {
    const sampleY = (y + 0.5) * scaleY - 0.5;
    const clampedY = Math.max(0, Math.min(maxY, sampleY));
    const y0 = Math.floor(clampedY);
    const y1 = Math.min(maxY, y0 + 1);
    const wy = clampedY - y0;

    for (let x = 0; x < dstWidth; x++) {
      const sampleX = (x + 0.5) * scaleX - 0.5;
      const clampedX = Math.max(0, Math.min(maxX, sampleX));
      const x0 = Math.floor(clampedX);
      const x1 = Math.min(maxX, x0 + 1);
      const wx = clampedX - x0;

      const topLeft = source[y0 * srcWidth + x0];
      const topRight = source[y0 * srcWidth + x1];
      const bottomLeft = source[y1 * srcWidth + x0];
      const bottomRight = source[y1 * srcWidth + x1];
      const top = topLeft + (topRight - topLeft) * wx;
      const bottom = bottomLeft + (bottomRight - bottomLeft) * wx;
      output[y * dstWidth + x] = top + (bottom - top) * wy;
    }
  }

  return output;
}

export function cleanForegroundFromMask(
  sourceRgba: Uint8ClampedArray,
  alphaFloat: Float32Array,
  width: number,
  height: number,
  bgInfo: BackgroundInfo,
): Uint8ClampedArray {
  const total = width * height;
  const output = new Uint8ClampedArray(total * 4);

  // 1. Normalisasi alpha awal dari mask AI (kontras tepi lebih tegas).
  const rawAlpha = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const a = alphaFloat[i];
    rawAlpha[i] = a > 0.78 ? 1.0 : a < 0.18 ? 0.0 : (a - 0.18) / 0.6;
  }

  // 2. Erode mask radius 2px (separable min filter) untuk mengikis halo
  //    latar lama di tepi rambut & bahu.
  const radius = 2;
  const horizontal = new Float32Array(total);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      let minA = rawAlpha[row + x];
      for (let dx = -radius; dx <= radius; dx++) {
        const nx = x + dx;
        if (nx < 0 || nx >= width) continue;
        const value = rawAlpha[row + nx];
        if (value < minA) minA = value;
      }
      horizontal[row + x] = minA;
    }
  }

  const eroded = new Float32Array(total);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let minA = horizontal[y * width + x];
      if (minA > 0) {
        for (let dy = -radius; dy <= radius; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= height) continue;
          const value = horizontal[ny * width + x];
          if (value < minA) minA = value;
        }
      }
      eroded[y * width + x] = minA;
    }
  }

  // 3. Soft feathering 3x3 agar tepi halus (tidak bergerigi).
  const finalAlpha = new Float32Array(total);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (x === 0 || x === width - 1 || y === 0 || y === height - 1) {
        finalAlpha[idx] = eroded[idx];
      } else {
        finalAlpha[idx] =
          (eroded[idx - width - 1] +
            eroded[idx - width] * 2 +
            eroded[idx - width + 1] +
            eroded[idx - 1] * 2 +
            eroded[idx] * 4 +
            eroded[idx + 1] * 2 +
            eroded[idx + width - 1] +
            eroded[idx + width] * 2 +
            eroded[idx + width + 1]) /
          16;
      }
    }
  }

  // 4. Terapkan alpha + color despill (hilangkan bocoran warna latar lama).
  for (let i = 0; i < total; i++) {
    const pIdx = i * 4;
    const a = finalAlpha[i];
    if (a <= 0.04) {
      output[pIdx + 3] = 0;
      continue;
    }

    let r = sourceRgba[pIdx];
    let g = sourceRgba[pIdx + 1];
    let b = sourceRgba[pIdx + 2];
    if (a < 0.92) {
      const dist = Math.hypot(r - bgInfo.r, g - bgInfo.g, b - bgInfo.b);
      if (dist < 110) {
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const despill = (1 - a) * (1 - dist / 110) * 0.85;
        r = Math.round(r * (1 - despill) + lum * despill);
        g = Math.round(g * (1 - despill) + lum * despill);
        b = Math.round(b * (1 - despill) + lum * despill);
      }
    }

    output[pIdx] = r;
    output[pIdx + 1] = g;
    output[pIdx + 2] = b;
    output[pIdx + 3] = Math.round(Math.min(1, a) * 255);
  }

  return output;
}

export function rgbaToImageData(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): ImageData {
  return new ImageData(new Uint8ClampedArray(rgba), width, height);
}
