export type Point = { x: number; y: number };

export function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/**
 * The sheet is centered in the view, then `translate(offset) scale(scale)`
 * is applied with a center origin. This keeps the page point currently under
 * `focus` (view coordinates, top-left origin) under `focus` after a size or
 * scale change.
 */
export function zoomAround(input: {
  oldWidth: number;
  oldHeight: number;
  oldScale: number;
  oldOffset: Point;
  newWidth: number;
  newHeight: number;
  newScale: number;
  viewWidth: number;
  viewHeight: number;
  focus: Point;
}): Point {
  const oldScale = safeScale(input.oldScale);
  const newScale = safeScale(input.newScale);
  const oldWidth = Math.max(1, input.oldWidth);
  const oldHeight = Math.max(1, input.oldHeight);
  const newWidth = Math.max(1, input.newWidth);
  const newHeight = Math.max(1, input.newHeight);
  const centerX = input.viewWidth / 2;
  const centerY = input.viewHeight / 2;
  const pageX = oldWidth / 2 + (input.focus.x - centerX - input.oldOffset.x) / oldScale;
  const pageY = oldHeight / 2 + (input.focus.y - centerY - input.oldOffset.y) / oldScale;
  const nextX = pageX * (newWidth / oldWidth);
  const nextY = pageY * (newHeight / oldHeight);
  const offset = {
    x: input.focus.x - centerX - newScale * (nextX - newWidth / 2),
    y: input.focus.y - centerY - newScale * (nextY - newHeight / 2),
  };
  return clampShift(offset, newWidth * newScale, newHeight * newScale, input.viewWidth, input.viewHeight);
}

function safeScale(value: number): number {
  if (!Number.isFinite(value) || value === 0) return 1;
  return value;
}

function clampShift(
  offset: Point,
  cssWidth: number,
  cssHeight: number,
  viewWidth: number,
  viewHeight: number,
): Point {
  const maxX = Math.abs(cssWidth - viewWidth) / 2;
  const maxY = Math.abs(cssHeight - viewHeight) / 2;
  return {
    x: clampNumber(offset.x, -maxX, maxX),
    y: clampNumber(offset.y, -maxY, maxY),
  };
}

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(max, Math.max(min, value));
}
