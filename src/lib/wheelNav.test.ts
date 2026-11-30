import { describe, expect, it } from 'vitest';
import { isWheelZoom, wheelPanDelta, wheelZoomFactor } from './wheelNav.ts';

describe('wheelPanDelta', () => {
  it('pans down (negative offset y) when the wheel scrolls down', () => {
    expect(wheelPanDelta({ deltaX: 0, deltaY: 100 })).toEqual({ x: 0, y: -100 });
  });

  it('uses deltaX for a horizontal wheel, and shift+vertical as horizontal', () => {
    expect(wheelPanDelta({ deltaX: 40, deltaY: 0 })).toEqual({ x: -40, y: 0 });
    expect(wheelPanDelta({ deltaX: 0, deltaY: 80, shiftKey: true })).toEqual({ x: -80, y: 0 });
  });

  it('does not swap again when shift+wheel already arrived as deltaX', () => {
    expect(wheelPanDelta({ deltaX: 80, deltaY: 0, shiftKey: true })).toEqual({ x: -80, y: 0 });
  });

  it('scales line and page delta modes', () => {
    expect(wheelPanDelta({ deltaX: 0, deltaY: 3, deltaMode: 1 })).toEqual({ x: 0, y: -48 });
    expect(wheelPanDelta({ deltaX: 0, deltaY: 1, deltaMode: 2 }, 400)).toEqual({ x: 0, y: -400 });
  });
});

describe('wheelZoomFactor', () => {
  it('zooms in on a negative delta and out on a positive one', () => {
    expect(wheelZoomFactor({ deltaX: 0, deltaY: -100 })).toBeGreaterThan(1);
    expect(wheelZoomFactor({ deltaX: 0, deltaY: 100 })).toBeLessThan(1);
  });

  it('treats ctrl or meta as a zoom gesture', () => {
    expect(isWheelZoom({ deltaX: 0, deltaY: 10, ctrlKey: true })).toBe(true);
    expect(isWheelZoom({ deltaX: 0, deltaY: 10, metaKey: true })).toBe(true);
    expect(isWheelZoom({ deltaX: 0, deltaY: 10 })).toBe(false);
  });
});
