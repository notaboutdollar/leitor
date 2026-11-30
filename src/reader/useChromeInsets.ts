import { useLayoutEffect, useState, type RefObject } from 'react';

export type ChromeInsets = { top: number; bottom: number };

const EMPTY: ChromeInsets = { top: 0, bottom: 0 };

/**
 * Measures the visible reader bars so padding can match their real height
 * (including safe-area insets), instead of a guessed constant.
 */
export function useChromeInsets(
  rootRef: RefObject<HTMLElement | null>,
  visible: boolean,
  extraKey?: string | number | boolean,
): ChromeInsets {
  const [insets, setInsets] = useState<ChromeInsets>(EMPTY);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || !visible) {
      setInsets((current) => (current.top === 0 && current.bottom === 0 ? current : EMPTY));
      return;
    }

    const measure = () => {
      const top = root.querySelector('.topbar')?.getBoundingClientRect().height ?? 0;
      const bottom = root.querySelector('.bottombar')?.getBoundingClientRect().height ?? 0;
      setInsets((current) =>
        almostEqual(current.top, top) && almostEqual(current.bottom, bottom)
          ? current
          : { top, bottom },
      );
    };

    measure();
    const observer = new ResizeObserver(measure);
    const topbar = root.querySelector('.topbar');
    const bottombar = root.querySelector('.bottombar');
    if (topbar) observer.observe(topbar);
    if (bottombar) observer.observe(bottombar);
    return () => observer.disconnect();
  }, [rootRef, visible, extraKey]);

  return visible ? insets : EMPTY;
}

function almostEqual(left: number, right: number): boolean {
  return Math.abs(left - right) < 0.5;
}
