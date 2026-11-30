import { useCallback, useEffect, useRef, useState } from 'react';
import {
  autoFinger,
  canTurn,
  computeCurl,
  curlProgress,
  passedThreshold,
  prefersReducedMotion,
  restFinger,
  type CurlDirection,
  type CurlFrame,
} from '../lib/pageCurl.ts';

type Size = { width: number; height: number };

type Options = {
  page: number;
  pageCount: number;
  enabled: boolean;
  getSize: () => Size;
  onCommit: (direction: CurlDirection) => void;
};

export function usePageCurl({ page, pageCount, enabled, getSize, onCommit }: Options) {
  const rootRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<CurlFrame | null>(null);
  const animRef = useRef(0);
  const busyRef = useRef(false);
  const directionRef = useRef<CurlDirection | null>(null);
  const [active, setActive] = useState<CurlDirection | null>(null);
  const [progress, setProgress] = useState(0);
  const [reduced, setReduced] = useState(false);

  const paint = useCallback((frame: CurlFrame | null) => {
    frameRef.current = frame;
    const node = rootRef.current;
    if (!node) return;
    if (!frame) {
      node.style.removeProperty('--curl-page-clip');
      node.style.removeProperty('--curl-flap-clip');
      node.style.removeProperty('--curl-fold-angle');
      node.style.removeProperty('--curl-fold-x');
      node.style.removeProperty('--curl-fold-y');
      node.style.removeProperty('--curl-shadow-width');
      node.style.removeProperty('--curl-progress');
      delete node.dataset.curl;
      node.dataset.curlProgress = '0';
      node.classList.remove('is-fade');
      return;
    }
    node.style.setProperty('--curl-page-clip', frame.pageClip);
    node.style.setProperty('--curl-flap-clip', frame.flapClip);
    node.style.setProperty('--curl-fold-angle', `${frame.foldAngle}deg`);
    node.style.setProperty('--curl-fold-x', `${frame.foldMid.x}px`);
    node.style.setProperty('--curl-fold-y', `${frame.foldMid.y}px`);
    node.style.setProperty('--curl-shadow-width', `${frame.shadowWidth}px`);
    node.style.setProperty('--curl-progress', String(frame.progress));
    node.dataset.curl = frame.direction;
    node.dataset.curlProgress = frame.progress.toFixed(3);
  }, []);

  const clear = useCallback(() => {
    busyRef.current = false;
    directionRef.current = null;
    paint(null);
    setActive(null);
    setProgress(0);
    setReduced(false);
  }, [paint]);

  useEffect(() => () => window.cancelAnimationFrame(animRef.current), []);

  const localPoint = useCallback((clientX: number, clientY: number) => {
    const size = getSize();
    const rect = rootRef.current?.getBoundingClientRect();
    if (!rect || rect.width < 1 || rect.height < 1) {
      return { x: size.width / 2, y: size.height / 2, width: size.width, height: size.height };
    }
    return {
      x: ((clientX - rect.left) / rect.width) * size.width,
      y: ((clientY - rect.top) / rect.height) * size.height,
      width: size.width,
      height: size.height,
    };
  }, [getSize]);

  const show = useCallback(
    (direction: CurlDirection, finger: { x: number; y: number }, width: number, height: number) => {
      const capped = capAtBound(direction, finger, width, height, page, pageCount);
      const frame = computeCurl({ direction, finger: capped, width, height });
      directionRef.current = direction;
      setActive(direction);
      setProgress(frame.progress);
      paint(frame);
      return frame;
    },
    [page, pageCount, paint],
  );

  const animateFinger = useCallback(
    (direction: CurlDirection, from: { x: number; y: number }, to: { x: number; y: number }, duration: number, done: (progress: number) => void) => {
      window.cancelAnimationFrame(animRef.current);
      busyRef.current = true;
      const size = getSize();
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / duration);
        const eased = t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
        const finger = { x: from.x + (to.x - from.x) * eased, y: from.y + (to.y - from.y) * eased };
        const frame = show(direction, finger, size.width, size.height);
        if (t < 1) {
          animRef.current = window.requestAnimationFrame(tick);
          return;
        }
        done(frame.progress);
      };
      animRef.current = window.requestAnimationFrame(tick);
    },
    [getSize, show],
  );

  const dragTo = useCallback(
    (clientX: number, clientY: number, direction: CurlDirection) => {
      if (!enabled) return;
      window.cancelAnimationFrame(animRef.current);
      busyRef.current = true;
      const point = localPoint(clientX, clientY);
      show(direction, point, point.width, point.height);
    },
    [enabled, localPoint, show],
  );

  const release = useCallback(() => {
    const frame = frameRef.current;
    const direction = directionRef.current;
    if (!frame || !direction) {
      clear();
      return;
    }
    const size = getSize();
    const bound = !canTurn(direction, page, pageCount);
    const complete = !bound && passedThreshold(frame.progress);
    const from = frame.finger;
    const to = complete
      ? autoFinger(direction, size.width, size.height, 1)
      : restFinger(direction, size.width, size.height);
    animateFinger(direction, from, to, complete ? 320 : 260, () => {
      if (complete) onCommit(direction);
      clear();
    });
  }, [animateFinger, clear, getSize, onCommit, page, pageCount]);

  const play = useCallback(
    (direction: CurlDirection) => {
      if (!enabled || busyRef.current) return;
      const size = getSize();
      if (size.width < 2 || size.height < 2) {
        if (canTurn(direction, page, pageCount)) onCommit(direction);
        return;
      }
      if (prefersReducedMotion()) {
        busyRef.current = true;
        setReduced(true);
        setActive(direction);
        rootRef.current?.classList.add('is-fade');
        if (rootRef.current) rootRef.current.dataset.curl = direction;
        window.setTimeout(() => {
          if (canTurn(direction, page, pageCount)) onCommit(direction);
          clear();
        }, 180);
        return;
      }
      if (!canTurn(direction, page, pageCount)) {
        const from = autoFinger(direction, size.width, size.height, 0.04);
        const mid = autoFinger(direction, size.width, size.height, 0.16);
        show(direction, from, size.width, size.height);
        animateFinger(direction, from, mid, 160, () => {
          animateFinger(direction, mid, from, 220, () => clear());
        });
        return;
      }
      const from = autoFinger(direction, size.width, size.height, 0);
      const to = autoFinger(direction, size.width, size.height, 1);
      show(direction, from, size.width, size.height);
      animateFinger(direction, from, to, 480, () => {
        onCommit(direction);
        clear();
      });
    },
    [animateFinger, clear, enabled, getSize, onCommit, page, pageCount, show],
  );

  return {
    rootRef,
    active,
    progress,
    reduced,
    isBusy: () => busyRef.current,
    dragTo,
    release,
    play,
    reset: clear,
  };
}

function capAtBound(
  direction: CurlDirection,
  finger: { x: number; y: number },
  width: number,
  height: number,
  page: number,
  pageCount: number,
) {
  if (canTurn(direction, page, pageCount)) return finger;
  const start = restFinger(direction, width, height);
  const progress = Math.min(0.12, curlProgress(direction, finger, width));
  const t = progress / 0.3;
  return {
    x: start.x + (finger.x - start.x) * t,
    y: start.y + (finger.y - start.y) * t,
  };
}
