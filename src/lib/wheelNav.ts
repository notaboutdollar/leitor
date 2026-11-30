export type WheelDelta = {
  deltaX: number;
  deltaY: number;
  deltaMode?: number;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
};

const LINE = 16;

function pixels(delta: number, deltaMode = 0, pageSize = 800): number {
  if (deltaMode === 1) return delta * LINE;
  if (deltaMode === 2) return delta * pageSize;
  return delta;
}

/** Offset added to the sheet: wheel down reveals the lower part of the page. */
export function wheelPanDelta(event: WheelDelta, pageSize = 800): { x: number; y: number } {
  let dx = pixels(event.deltaX, event.deltaMode, pageSize);
  let dy = pixels(event.deltaY, event.deltaMode, pageSize);
  if (event.shiftKey && Math.abs(dx) < Math.abs(dy)) {
    dx = dy;
    dy = 0;
  }
  return { x: 0 - dx, y: 0 - dy };
}

export function isWheelZoom(event: WheelDelta): boolean {
  return Boolean(event.ctrlKey || event.metaKey);
}

/** Multiplier for the current zoom. Negative deltaY (scroll up / pinch out) zooms in. */
export function wheelZoomFactor(event: WheelDelta, pageSize = 800): number {
  const dy = pixels(event.deltaY, event.deltaMode, pageSize);
  const factor = Math.exp(-dy * 0.0015);
  if (!Number.isFinite(factor) || factor <= 0) return 1;
  return Math.min(2, Math.max(0.5, factor));
}
