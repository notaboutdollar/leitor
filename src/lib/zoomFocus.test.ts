import { describe, expect, it } from 'vitest';
import { midpoint, zoomAround } from './zoomFocus.ts';

function visual(input: {
  width: number;
  height: number;
  scale: number;
  offset: { x: number; y: number };
  viewWidth: number;
  viewHeight: number;
  page: { x: number; y: number };
}) {
  return {
    x: input.viewWidth / 2 + input.offset.x + input.scale * (input.page.x - input.width / 2),
    y: input.viewHeight / 2 + input.offset.y + input.scale * (input.page.y - input.height / 2),
  };
}

describe('midpoint', () => {
  it('averages two touch points', () => {
    expect(midpoint({ x: 10, y: 10 }, { x: 30, y: 50 })).toEqual({ x: 20, y: 30 });
  });
});

describe('zoomAround', () => {
  const view = { viewWidth: 390, viewHeight: 844 };

  it('keeps a zero offset when zooming about the center', () => {
    const next = zoomAround({
      oldWidth: 300,
      oldHeight: 600,
      oldScale: 1,
      oldOffset: { x: 0, y: 0 },
      newWidth: 600,
      newHeight: 1200,
      newScale: 1,
      focus: { x: 195, y: 422 },
      ...view,
    });
    expect(next.x).toBeCloseTo(0, 6);
    expect(next.y).toBeCloseTo(0, 6);
  });

  it('keeps the focused page point under the fingers', () => {
    const old = { width: 300, height: 600, scale: 1, offset: { x: 0, y: 0 } };
    const focus = { x: 240, y: 400 };
    const page = {
      x: old.width / 2 + (focus.x - 195 - old.offset.x) / old.scale,
      y: old.height / 2 + (focus.y - 422 - old.offset.y) / old.scale,
    };
    const next = zoomAround({
      oldWidth: old.width,
      oldHeight: old.height,
      oldScale: old.scale,
      oldOffset: old.offset,
      newWidth: 300,
      newHeight: 600,
      newScale: 2,
      focus,
      ...view,
    });
    const after = visual({
      width: 300,
      height: 600,
      scale: 2,
      offset: next,
      ...view,
      page,
    });
    expect(after.x).toBeCloseTo(focus.x, 5);
    expect(after.y).toBeCloseTo(focus.y, 5);
  });

  it('does not jump when a pinch scale is committed to a larger sheet', () => {
    const focus = { x: 260, y: 180 };
    const during = zoomAround({
      oldWidth: 300,
      oldHeight: 600,
      oldScale: 1,
      oldOffset: { x: 0, y: 0 },
      newWidth: 300,
      newHeight: 600,
      newScale: 2,
      focus,
      ...view,
    });
    const committed = zoomAround({
      oldWidth: 300,
      oldHeight: 600,
      oldScale: 2,
      oldOffset: during,
      newWidth: 600,
      newHeight: 1200,
      newScale: 1,
      focus,
      ...view,
    });
    const page = {
      x: 300 + (focus.x - 195 - during.x) / 2,
      y: 600 + (focus.y - 422 - during.y) / 2,
    };
    const before = visual({
      width: 300,
      height: 600,
      scale: 2,
      offset: during,
      ...view,
      page,
    });
    const after = visual({
      width: 600,
      height: 1200,
      scale: 1,
      offset: committed,
      ...view,
      page: { x: page.x * 2, y: page.y * 2 },
    });
    expect(after.x).toBeCloseTo(before.x, 5);
    expect(after.y).toBeCloseTo(before.y, 5);
  });
});
