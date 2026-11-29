import { describe, expect, it } from 'vitest';
import { classifyGesture } from './gestures.ts';

const base = { dx: 0, dy: 0, xRatio: 0.5, pointers: 1, pageOverflows: false };

describe('classifyGesture', () => {
  it('divides the screen into previous, chrome, and next', () => {
    expect(classifyGesture({ ...base, xRatio: 0.1 })).toEqual({ type: 'tap', zone: 'prev' });
    expect(classifyGesture({ ...base, xRatio: 1 / 3 })).toEqual({ type: 'tap', zone: 'chrome' });
    expect(classifyGesture({ ...base, xRatio: 0.5 })).toEqual({ type: 'tap', zone: 'chrome' });
    expect(classifyGesture({ ...base, xRatio: 2 / 3 })).toEqual({ type: 'tap', zone: 'chrome' });
    expect(classifyGesture({ ...base, xRatio: 0.9 })).toEqual({ type: 'tap', zone: 'next' });
  });

  it('swipes horizontally when the page fits', () => {
    expect(classifyGesture({ ...base, dx: -80, dy: 4 })).toEqual({ type: 'swipe', direction: 'next' });
    expect(classifyGesture({ ...base, dx: 80, dy: 4 })).toEqual({ type: 'swipe', direction: 'prev' });
    expect(classifyGesture({ ...base, dx: 10, dy: 80 })).toEqual({ type: 'none' });
    expect(classifyGesture({ ...base, dx: 30, dy: 0 })).toEqual({ type: 'none' });
  });

  it('pans instead of turning when the page is zoomed, and detects a pinch', () => {
    expect(classifyGesture({ ...base, dx: -80, pageOverflows: true })).toEqual({ type: 'pan' });
    expect(classifyGesture({ ...base, pageOverflows: true, xRatio: 0.9 })).toEqual({
      type: 'tap',
      zone: 'next',
    });
    expect(classifyGesture({ ...base, pointers: 2, dx: 4 })).toEqual({ type: 'pinch' });
  });
});
