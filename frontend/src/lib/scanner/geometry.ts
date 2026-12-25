import type { Point, Quad } from './types';

/**
 * Menghitung area potong object-cover agar koordinat video & overlay selalu presisi.
 */
export function getCoverCropRect(
  videoW: number,
  videoH: number,
  containerW: number,
  containerH: number,
): { sx: number; sy: number; sw: number; sh: number } {
  const videoAspect = videoW / videoH;
  const containerAspect = containerW / containerH;
  let sx = 0;
  let sy = 0;
  let sw = videoW;
  let sh = videoH;

  if (videoAspect > containerAspect) {
    sw = videoH * containerAspect;
    sx = (videoW - sw) / 2;
  } else {
    sh = videoW / containerAspect;
    sy = (videoH - sh) / 2;
  }
  return { sx, sy, sw, sh };
}

/**
 * Mengurutkan 4 titik sudut secara konsisten: [TL, TR, BR, BL].
 */
export function orderQuadPoints(pts: Point[]): Quad {
  const cx = (pts[0].x + pts[1].x + pts[2].x + pts[3].x) / 4;
  const cy = (pts[0].y + pts[1].y + pts[2].y + pts[3].y) / 4;

  const sorted = pts
    .map((p) => ({ ...p }))
    .sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));

  let tlIdx = 0;
  let minSum = Infinity;
  for (let i = 0; i < 4; i++) {
    const s = sorted[i].x + sorted[i].y;
    if (s < minSum) {
      minSum = s;
      tlIdx = i;
    }
  }

  return [
    sorted[tlIdx],
    sorted[(tlIdx + 1) % 4],
    sorted[(tlIdx + 2) % 4],
    sorted[(tlIdx + 3) % 4],
  ];
}

export function polygonArea(pts: Point[]): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length;
    area += pts[i].x * pts[j].y - pts[j].x * pts[i].y;
  }
  return Math.abs(area) * 0.5;
}

/**
 * Convex Hull (Andrew's Monotone Chain) untuk mengekstrak kontur luar dokumen.
 */
export function computeConvexHull(points: Point[]): Point[] {
  if (points.length <= 3) return points;
  const pts = points
    .slice()
    .sort((a, b) => (a.x !== b.x ? a.x - b.x : a.y - b.y));
  const cross = (o: Point, a: Point, b: Point) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

  const lower: Point[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }

  const upper: Point[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }

  lower.pop();
  upper.pop();
  return lower.concat(upper);
}
