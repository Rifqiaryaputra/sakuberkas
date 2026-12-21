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
  const refinedAlpha = new Float32Array(alphaFloat);

  for (let i = 0; i < total; i++) {
    if (refinedAlpha[i] > 0.72) {
      refinedAlpha[i] = 1.0;
    } else if (refinedAlpha[i] < 0.12) {
      refinedAlpha[i] = 0.0;
    }
  }

  if (bgInfo.isUniformStudioBg) {
    const visited = new Uint8Array(total);
    const distFromOutside = new Uint8Array(total);
    distFromOutside.fill(255);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    for (let i = 0; i < total; i++) {
      if (refinedAlpha[i] === 0) {
        visited[i] = 1;
        distFromOutside[i] = 0;
        queue[tail++] = i;
      }
    }

    const maxEdgeTrimPx = 6;
    const strictColorTol = 38;

    while (head < tail) {
      const current = queue[head++];
      const distance = distFromOutside[current];
      if (distance >= maxEdgeTrimPx) continue;

      const cx = current % width;
      const cy = (current - cx) / width;
      const neighbors: number[] = [];
      if (cx > 0) neighbors.push(current - 1);
      if (cx < width - 1) neighbors.push(current + 1);
      if (cy > 0) neighbors.push(current - width);
      if (cy < height - 1) neighbors.push(current + width);

      for (const neighbor of neighbors) {
        if (visited[neighbor]) continue;
        const pIdx = neighbor * 4;
        const r = sourceRgba[pIdx];
        const g = sourceRgba[pIdx + 1];
        const b = sourceRgba[pIdx + 2];
        const colorDist = Math.hypot(r - bgInfo.r, g - bgInfo.g, b - bgInfo.b);

        if (colorDist <= strictColorTol) {
          visited[neighbor] = 1;
          distFromOutside[neighbor] = distance + 1;
          refinedAlpha[neighbor] = 0.0;
          queue[tail++] = neighbor;
        } else if (colorDist <= strictColorTol * 1.45 && distance <= 2) {
          const factor =
            (colorDist - strictColorTol) / (strictColorTol * 0.45);
          refinedAlpha[neighbor] = Math.min(
            refinedAlpha[neighbor],
            Math.max(0.15, factor),
          );
        }
      }
    }
  }

  const smoothedAlpha = new Float32Array(total);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const c = refinedAlpha[idx];
      if (
        x === 0 ||
        x === width - 1 ||
        y === 0 ||
        y === height - 1 ||
        c === 0 ||
        c === 1
      ) {
        smoothedAlpha[idx] = c;
      } else {
        const sum =
          refinedAlpha[idx - width - 1] +
          refinedAlpha[idx - width] * 2 +
          refinedAlpha[idx - width + 1] +
          refinedAlpha[idx - 1] * 2 +
          c * 4 +
          refinedAlpha[idx + 1] * 2 +
          refinedAlpha[idx + width - 1] +
          refinedAlpha[idx + width] * 2 +
          refinedAlpha[idx + width + 1];
        smoothedAlpha[idx] = sum / 16.0;
      }
    }
  }

  for (let i = 0; i < total; i++) {
    const pIdx = i * 4;
    let r = sourceRgba[pIdx];
    let g = sourceRgba[pIdx + 1];
    let b = sourceRgba[pIdx + 2];
    const alpha = smoothedAlpha[i];

    if (alpha <= 0.03) {
      output[pIdx + 3] = 0;
      continue;
    }

    if (alpha < 0.75 && bgInfo.isUniformStudioBg) {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const blend = (0.75 - alpha) * 0.65;
      r = Math.round(r * (1 - blend) + lum * blend);
      g = Math.round(g * (1 - blend) + lum * blend);
      b = Math.round(b * (1 - blend) + lum * blend);
    }

    output[pIdx] = r;
    output[pIdx + 1] = g;
    output[pIdx + 2] = b;
    output[pIdx + 3] = Math.round(Math.min(1, alpha) * 255);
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
