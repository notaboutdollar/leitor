import { describe, expect, it } from 'vitest';
import {
  autoFinger,
  canTurn,
  clampFinger,
  computeCurl,
  cornerFor,
  curlProgress,
  directionFromDelta,
  passedThreshold,
  prefersReducedMotion,
  CURL_THRESHOLD,
} from './pageCurl.ts';

describe('turn helpers', () => {
  it('blocks a turn off the ends of the book', () => {
    expect(canTurn('next', 6, 6)).toBe(false);
    expect(canTurn('prev', 1, 6)).toBe(false);
    expect(canTurn('next', 1, 6)).toBe(true);
    expect(canTurn('prev', 2, 6)).toBe(true);
    expect(canTurn('next', 1, 1)).toBe(false);
  });

  it('reads direction, corner, and progress from the finger', () => {
    expect(directionFromDelta(-40)).toBe('next');
    expect(directionFromDelta(40)).toBe('prev');
    expect(cornerFor('next', 10, 800)).toBe('top-right');
    expect(cornerFor('next', 700, 800)).toBe('bottom-right');
    expect(cornerFor('prev', 700, 800)).toBe('bottom-left');
    expect(curlProgress('next', { x: 200, y: 400 }, 400)).toBeCloseTo(0.5);
    expect(curlProgress('prev', { x: 100, y: 400 }, 400)).toBeCloseTo(0.25);
    expect(passedThreshold(CURL_THRESHOLD)).toBe(true);
    expect(passedThreshold(CURL_THRESHOLD - 0.05)).toBe(false);
  });

  it('builds a clip for the remaining page and a flap that follows the finger', () => {
    const frame = computeCurl({
      direction: 'next',
      finger: { x: 180, y: 620 },
      width: 390,
      height: 844,
    });
    expect(frame.progress).toBeGreaterThan(0.4);
    expect(frame.pageClip.startsWith('polygon(')).toBe(true);
    expect(frame.flapClip).toContain('px');
    expect(frame.fold[0]).not.toEqual(frame.fold[1]);
    expect(frame.finger.x).toBeLessThan(390);
  });

  it('clamps an extreme finger so a fold still exists', () => {
    const corner = 'bottom-right' as const;
    const clamped = clampFinger({ x: -2000, y: -2000 }, corner, 390, 844);
    expect(clamped.x).toBeGreaterThan(-390);
    expect(computeCurl({ direction: 'next', finger: clamped, width: 390, height: 844 }).pageClip).toMatch(
      /polygon/,
    );
  });

  it('animates an auto-turn from the edge across the page', () => {
    const start = autoFinger('next', 390, 844, 0);
    const end = autoFinger('next', 390, 844, 1);
    expect(start.x).toBeGreaterThan(300);
    expect(end.x).toBeLessThan(0);
    expect(curlProgress('next', end, 390)).toBeGreaterThan(CURL_THRESHOLD);
  });

  it('detects reduced motion from a media query', () => {
    expect(prefersReducedMotion({ matches: true })).toBe(true);
    expect(prefersReducedMotion({ matches: false })).toBe(false);
  });
});
