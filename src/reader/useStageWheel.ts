import { useEffect, useRef, type RefObject } from 'react';
import { isWheelZoom, wheelPanDelta, wheelZoomFactor } from '../lib/wheelNav.ts';

type Point = { x: number; y: number };

type Handlers = {
  canPan: boolean;
  onPan: (delta: Point) => void;
  onZoom: (factor: number, focus: Point) => void;
};

/**
 * Desktop wheel / trackpad on the page stage only: pan when the page overflows
 * or is zoomed, ctrl/meta+wheel zooms about the cursor. Never turns the page.
 */
export function useStageWheel(
  ref: RefObject<HTMLElement | null>,
  handlers: Handlers,
  enabled: boolean,
) {
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  }, [handlers]);

  useEffect(() => {
    const element = ref.current;
    if (!element || !enabled) return;

    const onWheel = (event: WheelEvent) => {
      const next = handlersRef.current;
      const rect = element.getBoundingClientRect();
      if (isWheelZoom(event)) {
        event.preventDefault();
        next.onZoom(wheelZoomFactor(event, rect.height), {
          x: event.clientX - rect.left,
          y: event.clientY - rect.top,
        });
        return;
      }
      if (!next.canPan) return;
      const delta = wheelPanDelta(event, rect.height);
      if (delta.x === 0 && delta.y === 0) return;
      event.preventDefault();
      next.onPan(delta);
    };

    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [enabled, ref]);
}
