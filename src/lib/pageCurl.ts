export type Point = { x: number; y: number };
export type CurlDirection = 'next' | 'prev';
export type CurlCorner = 'top-right' | 'bottom-right' | 'top-left' | 'bottom-left';

export const CURL_THRESHOLD = 0.3;
export const CURL_EDGE_PX = 36;

export type CurlFrame = {
  direction: CurlDirection;
  corner: CurlCorner;
  progress: number;
  finger: Point;
  fold: [Point, Point];
  pageClip: string;
  flapClip: string;
  foldAngle: number;
  foldMid: Point;
  shadowWidth: number;
};

export function prefersReducedMotion(media: { matches: boolean } | null = defaultMotion()): boolean {
  return Boolean(media?.matches);
}

function defaultMotion(): { matches: boolean } | null {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)');
  } catch {
    return null;
  }
}

export function canTurn(direction: CurlDirection, page: number, pageCount: number): boolean {
  if (pageCount <= 1) return false;
  if (direction === 'next') return page < pageCount;
  return page > 1;
}

export function directionFromDelta(dx: number): CurlDirection {
  return dx < 0 ? 'next' : 'prev';
}

export function cornerFor(direction: CurlDirection, fingerY: number, height: number): CurlCorner {
  const top = fingerY < height / 2;
  if (direction === 'next') return top ? 'top-right' : 'bottom-right';
  return top ? 'top-left' : 'bottom-left';
}

export function cornerPoint(corner: CurlCorner, width: number, height: number): Point {
  switch (corner) {
    case 'top-right':
      return { x: width, y: 0 };
    case 'bottom-right':
      return { x: width, y: height };
    case 'top-left':
      return { x: 0, y: 0 };
    case 'bottom-left':
      return { x: 0, y: height };
  }
}

export function curlProgress(direction: CurlDirection, finger: Point, width: number): number {
  if (width <= 0) return 0;
  if (direction === 'next') return clamp01((width - finger.x) / width);
  return clamp01(finger.x / width);
}

export function passedThreshold(progress: number): boolean {
  return progress >= CURL_THRESHOLD;
}

export function nearTurnEdge(
  x: number,
  width: number,
  direction: CurlDirection | null,
  edge = CURL_EDGE_PX,
): boolean {
  if (width <= 0) return false;
  if (direction === 'next' || direction == null) {
    if (x >= width - edge) return true;
  }
  if (direction === 'prev' || direction == null) {
    if (x <= edge) return true;
  }
  return false;
}

/** Autopilot path for a tap, key, or button turn: the grabbed corner travels across the page. */
export function autoFinger(direction: CurlDirection, width: number, height: number, t: number): Point {
  const u = easeInOut(clamp01(t));
  if (direction === 'next') {
    return {
      x: lerp(width - 2, -width * 0.18, u),
      y: lerp(height * 0.84, height * 0.58, u),
    };
  }
  return {
    x: lerp(2, width * 1.18, u),
    y: lerp(height * 0.84, height * 0.58, u),
  };
}

export function restFinger(direction: CurlDirection, width: number, height: number): Point {
  return autoFinger(direction, width, height, 0);
}

export function clampFinger(
  finger: Point,
  corner: CurlCorner,
  width: number,
  height: number,
): Point {
  const C = cornerPoint(corner, width, height);
  let point = {
    x: clamp(finger.x, -width * 0.25, width * 1.25),
    y: clamp(finger.y, -height * 0.05, height * 1.05),
  };
  // Keep the corner from being dragged almost onto itself (zero fold).
  if (Math.hypot(point.x - C.x, point.y - C.y) < 8) {
    point = { x: C.x + (corner.endsWith('right') ? -8 : 8), y: C.y + (corner.startsWith('top') ? 8 : -8) };
  }
  for (let step = 0; step < 16; step += 1) {
    if (foldHits(C, point, width, height)) return point;
    point = { x: (point.x + C.x) / 2, y: (point.y + C.y) / 2 };
  }
  return point;
}

export function computeCurl(input: {
  direction: CurlDirection;
  finger: Point;
  width: number;
  height: number;
}): CurlFrame {
  const width = Math.max(1, input.width);
  const height = Math.max(1, input.height);
  const corner = cornerFor(input.direction, input.finger.y, height);
  const C = cornerPoint(corner, width, height);
  const finger = clampFinger(input.finger, corner, width, height);
  const hits = foldHits(C, finger, width, height) ?? defaultFold(C, width, height);
  const progress = curlProgress(input.direction, finger, width);
  const mid = { x: (hits[0].x + hits[1].x) / 2, y: (hits[0].y + hits[1].y) / 2 };
  const angle = (Math.atan2(hits[1].y - hits[0].y, hits[1].x - hits[0].x) * 180) / Math.PI;
  return {
    direction: input.direction,
    corner,
    progress,
    finger,
    fold: hits,
    pageClip: pageClipPath(C, hits, width, height),
    flapClip: polygon([hits[0], finger, hits[1]]),
    foldAngle: angle,
    foldMid: mid,
    shadowWidth: 18 + progress * 28,
  };
}

export function foldHits(C: Point, P: Point, width: number, height: number): [Point, Point] | null {
  const mid = { x: (C.x + P.x) / 2, y: (C.y + P.y) / 2 };
  const vx = P.x - C.x;
  const vy = P.y - C.y;
  if (Math.hypot(vx, vy) < 0.5) return null;
  const hits = intersectLineWithRect(vx, vy, vx * mid.x + vy * mid.y, width, height);
  if (hits.length < 2) return null;
  return [hits[0]!, hits[1]!];
}

function defaultFold(C: Point, width: number, height: number): [Point, Point] {
  if (C.x > width / 2) return [{ x: width, y: 0 }, { x: width, y: height }];
  return [{ x: 0, y: 0 }, { x: 0, y: height }];
}

function pageClipPath(corner: Point, fold: [Point, Point], width: number, height: number): string {
  const corners: Point[] = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ];
  const mid = { x: (fold[0].x + fold[1].x) / 2, y: (fold[0].y + fold[1].y) / 2 };
  const remain: Point[] = [];
  const keep = (point: Point) =>
    (point.x - mid.x) * (corner.x - mid.x) + (point.y - mid.y) * (corner.y - mid.y) <= 0.5;

  for (let index = 0; index < corners.length; index += 1) {
    const current = corners[index]!;
    const next = corners[(index + 1) % corners.length]!;
    const currentKeep = keep(current);
    const nextKeep = keep(next);
    if (currentKeep) remain.push(current);
    if (currentKeep !== nextKeep) {
      const hit = edgeIntersection(current, next, fold[0], fold[1]);
      if (hit) remain.push(hit);
    }
  }
  if (remain.length < 3) {
    return keep(corners[0]!)
      ? polygon(corners)
      : polygon([fold[0], fold[1], corners[0]!]);
  }
  return polygon(remain);
}

function edgeIntersection(a: Point, b: Point, c: Point, d: Point): Point | null {
  const denom = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
  if (Math.abs(denom) < 1e-6) return null;
  const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / denom;
  if (t < -0.01 || t > 1.01) return null;
  return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
}

function intersectLineWithRect(a: number, b: number, c: number, width: number, height: number): Point[] {
  const hits: Point[] = [];
  const add = (point: Point) => {
    if (point.x < -0.5 || point.x > width + 0.5 || point.y < -0.5 || point.y > height + 0.5) return;
    const x = clamp(point.x, 0, width);
    const y = clamp(point.y, 0, height);
    if (hits.some((existing) => Math.hypot(existing.x - x, existing.y - y) < 0.8)) return;
    hits.push({ x, y });
  };
  if (Math.abs(b) > 1e-6) {
    add({ x: 0, y: c / b });
    add({ x: width, y: (c - a * width) / b });
  }
  if (Math.abs(a) > 1e-6) {
    add({ x: c / a, y: 0 });
    add({ x: (c - b * height) / a, y: height });
  }
  return hits;
}

export function polygon(points: readonly Point[]): string {
  return `polygon(${points.map((point) => `${round(point.x)}px ${round(point.y)}px`).join(', ')})`;
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
