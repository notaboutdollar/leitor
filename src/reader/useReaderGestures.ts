import { useEffect, useRef, type RefObject } from 'react';
import { classifyGesture, type TapZone } from '../lib/gestures.ts';
import type { CurlDirection } from '../lib/pageCurl.ts';

type Point = { x: number; y: number };

type Handlers = {
  pageOverflows: boolean;
  allowVerticalScroll?: boolean;
  allowPageTurn?: boolean;
  getOffset: () => Point;
  onTap: (zone: TapZone) => void;
  onSwipe: (direction: 'prev' | 'next') => void;
  onPan: (offset: Point) => void;
  onPinchStart?: (focus: Point) => void;
  onPinch: (ratio: number, focus: Point) => void;
  onPinchEnd: (ratio: number, focus: Point) => void;
  onTurnDrag?: (direction: CurlDirection, point: Point) => void;
  onTurnEnd?: () => void;
  onTurnCancel?: () => void;
  onDoubleTap?: () => void;
};

export function useReaderGestures(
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

    let tracking = false;
    let pinching = false;
    let turning = false;
    let turnDirection: CurlDirection | null = null;
    let pinchStart = 0;
    let lastRatio = 1;
    let lastFocus: Point = { x: 0, y: 0 };
    let startX = 0;
    let startY = 0;
    let origin = { x: 0, y: 0 };
    let mouseDown = false;
    let mouseMoved = false;
    let swallowClick = false;
    let swallowTimer = 0;
    let lastTapAt = 0;
    let lastTapX = 0;
    let lastTapY = 0;

    const armSwallow = () => {
      swallowClick = true;
      window.clearTimeout(swallowTimer);
      swallowTimer = window.setTimeout(() => {
        swallowClick = false;
      }, 500);
    };

    const focusOf = (first: Touch, second: Touch): Point => {
      const rect = element.getBoundingClientRect();
      return {
        x: (first.clientX + second.clientX) / 2 - rect.left,
        y: (first.clientY + second.clientY) / 2 - rect.top,
      };
    };

    const beginPinch = (first: Touch, second: Touch) => {
      if (turning) {
        handlersRef.current.onTurnCancel?.();
        turning = false;
        turnDirection = null;
      }
      pinching = true;
      tracking = false;
      pinchStart = distance(first, second);
      lastRatio = 1;
      lastFocus = focusOf(first, second);
      handlersRef.current.onPinchStart?.(lastFocus);
    };

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length >= 2) {
        const first = event.touches[0];
        const second = event.touches[1];
        if (!first || !second) return;
        event.preventDefault();
        beginPinch(first, second);
        return;
      }
      const touch = event.touches[0];
      if (!touch || pinching) return;
      tracking = true;
      turning = false;
      turnDirection = null;
      startX = touch.clientX;
      startY = touch.clientY;
      origin = handlersRef.current.getOffset();
    };

    const onTouchMove = (event: TouchEvent) => {
      if (event.touches.length >= 2 && pinchStart > 0) {
        const first = event.touches[0];
        const second = event.touches[1];
        if (!first || !second) return;
        event.preventDefault();
        if (!pinching) beginPinch(first, second);
        lastRatio = distance(first, second) / pinchStart;
        lastFocus = focusOf(first, second);
        handlersRef.current.onPinch(lastRatio, lastFocus);
        return;
      }
      if (!tracking || event.touches.length !== 1) return;
      const touch = event.touches[0];
      if (!touch) return;
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      const handlers = handlersRef.current;
      const horizontal = Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 12;
      const edgePull = Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.15;

      if (turning && handlers.onTurnDrag && turnDirection) {
        event.preventDefault();
        handlers.onTurnDrag(turnDirection, { x: touch.clientX, y: touch.clientY });
        return;
      }

      if (handlers.allowPageTurn && handlers.onTurnDrag && (horizontal || edgePull)) {
        event.preventDefault();
        turning = true;
        turnDirection = dx < 0 ? 'next' : 'prev';
        handlers.onTurnDrag(turnDirection, { x: touch.clientX, y: touch.clientY });
        return;
      }

      if (handlers.allowVerticalScroll) {
        if (horizontal) event.preventDefault();
        return;
      }

      if (handlers.pageOverflows && Math.hypot(dx, dy) > 12) {
        event.preventDefault();
        handlers.onPan({ x: origin.x + dx, y: origin.y + dy });
      } else {
        event.preventDefault();
      }
    };

    const finishTouch = (event: TouchEvent, cancelled: boolean) => {
      if (pinching && event.touches.length < 2) {
        pinching = false;
        pinchStart = 0;
        tracking = false;
        turning = false;
        turnDirection = null;
        handlersRef.current.onPinchEnd(lastRatio, lastFocus);
        armSwallow();
        return;
      }
      if (!tracking || event.touches.length > 0) return;
      tracking = false;
      const touch = event.changedTouches[0];
      if (turning) {
        turning = false;
        turnDirection = null;
        if (cancelled) handlersRef.current.onTurnCancel?.();
        else handlersRef.current.onTurnEnd?.();
        armSwallow();
        return;
      }
      if (!touch || cancelled) return;
      const rect = element.getBoundingClientRect();
      const gesture = classifyGesture({
        dx: touch.clientX - startX,
        dy: touch.clientY - startY,
        xRatio: rect.width > 0 ? (touch.clientX - rect.left) / rect.width : 0.5,
        pointers: 1,
        pageOverflows: handlersRef.current.pageOverflows,
      });
      if (gesture.type === 'tap') {
        const now = Date.now();
        const close =
          now - lastTapAt < 320 && Math.hypot(touch.clientX - lastTapX, touch.clientY - lastTapY) < 28;
        if (close && handlersRef.current.onDoubleTap) {
          lastTapAt = 0;
          handlersRef.current.onDoubleTap();
        } else {
          lastTapAt = now;
          lastTapX = touch.clientX;
          lastTapY = touch.clientY;
          handlersRef.current.onTap(gesture.zone);
        }
      } else if (gesture.type === 'swipe') handlersRef.current.onSwipe(gesture.direction);
      armSwallow();
    };

    const onClick = (event: MouseEvent) => {
      if (swallowClick) {
        swallowClick = false;
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      const rect = element.getBoundingClientRect();
      const gesture = classifyGesture({
        dx: 0,
        dy: 0,
        xRatio: rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0.5,
        pointers: 1,
        pageOverflows: false,
      });
      if (gesture.type === 'tap') handlersRef.current.onTap(gesture.zone);
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || event.button !== 0) return;
      mouseDown = true;
      mouseMoved = false;
      turning = false;
      turnDirection = null;
      startX = event.clientX;
      startY = event.clientY;
      origin = handlersRef.current.getOffset();
      try {
        element.setPointerCapture(event.pointerId);
      } catch {
        // The pointer can already be gone on a very fast click.
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!mouseDown || event.pointerType !== 'mouse') return;
      const dx = event.clientX - startX;
      const dy = event.clientY - startY;
      if (Math.hypot(dx, dy) > 4) mouseMoved = true;
      const handlers = handlersRef.current;
      const horizontal = Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 12;
      if (turning && handlers.onTurnDrag && turnDirection) {
        handlers.onTurnDrag(turnDirection, { x: event.clientX, y: event.clientY });
        return;
      }
      if (handlers.allowPageTurn && handlers.onTurnDrag && mouseMoved && horizontal) {
        turning = true;
        turnDirection = dx < 0 ? 'next' : 'prev';
        handlers.onTurnDrag(turnDirection, { x: event.clientX, y: event.clientY });
        return;
      }
      if (handlers.pageOverflows && mouseMoved) {
        handlers.onPan({ x: origin.x + dx, y: origin.y + dy });
      }
    };

    const onPointerUp = (event: PointerEvent) => {
      if (!mouseDown || event.pointerType !== 'mouse') return;
      mouseDown = false;
      if (turning) {
        turning = false;
        turnDirection = null;
        handlersRef.current.onTurnEnd?.();
        armSwallow();
        return;
      }
      if (mouseMoved) armSwallow();
    };

    const onTouchEnd = (event: TouchEvent) => finishTouch(event, false);
    const onTouchCancel = (event: TouchEvent) => finishTouch(event, true);
    const onContextMenu = (event: Event) => event.preventDefault();

    element.addEventListener('touchstart', onTouchStart, { passive: false });
    element.addEventListener('touchmove', onTouchMove, { passive: false });
    element.addEventListener('touchend', onTouchEnd);
    element.addEventListener('touchcancel', onTouchCancel);
    element.addEventListener('click', onClick);
    element.addEventListener('pointerdown', onPointerDown);
    element.addEventListener('pointermove', onPointerMove);
    element.addEventListener('pointerup', onPointerUp);
    element.addEventListener('pointercancel', onPointerUp);
    element.addEventListener('contextmenu', onContextMenu);

    return () => {
      window.clearTimeout(swallowTimer);
      element.removeEventListener('touchstart', onTouchStart);
      element.removeEventListener('touchmove', onTouchMove);
      element.removeEventListener('touchend', onTouchEnd);
      element.removeEventListener('touchcancel', onTouchCancel);
      element.removeEventListener('click', onClick);
      element.removeEventListener('pointerdown', onPointerDown);
      element.removeEventListener('pointermove', onPointerMove);
      element.removeEventListener('pointerup', onPointerUp);
      element.removeEventListener('pointercancel', onPointerUp);
      element.removeEventListener('contextmenu', onContextMenu);
    };
  }, [enabled, ref]);
}

function distance(a: Touch, b: Touch): number {
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}
