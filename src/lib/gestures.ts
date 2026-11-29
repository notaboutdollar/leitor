export type TapZone = 'prev' | 'next' | 'chrome';

export type Gesture =
  | { type: 'tap'; zone: TapZone }
  | { type: 'swipe'; direction: 'prev' | 'next' }
  | { type: 'pan' }
  | { type: 'pinch' }
  | { type: 'none' };

const TAP_SLOP = 12;
const SWIPE_DISTANCE = 48;

export function classifyGesture(input: {
  dx: number;
  dy: number;
  xRatio: number;
  pointers: number;
  pageOverflows: boolean;
}): Gesture {
  if (input.pointers >= 2) return { type: 'pinch' };
  const distanceX = Math.abs(input.dx);
  const distanceY = Math.abs(input.dy);
  if (distanceX < TAP_SLOP && distanceY < TAP_SLOP) {
    return { type: 'tap', zone: tapZone(input.xRatio) };
  }
  if (input.pageOverflows) return { type: 'pan' };
  if (distanceX >= SWIPE_DISTANCE && distanceX > distanceY * 1.15) {
    return { type: 'swipe', direction: input.dx < 0 ? 'next' : 'prev' };
  }
  return { type: 'none' };
}

export function tapZone(xRatio: number): TapZone {
  if (xRatio < 1 / 3) return 'prev';
  if (xRatio > 2 / 3) return 'next';
  return 'chrome';
}
