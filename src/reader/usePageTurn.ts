import { useLayoutEffect, useRef, type RefObject } from 'react';

const EASE = 'cubic-bezier(0.22, 0.61, 0.36, 1)';

/**
 * Eases each newly painted page in: a short slide from the side the reader
 * turned toward, or only a quick fade when reduced motion is preferred.
 * It animates `translate`, `scale`, and `opacity`, so the inline pan and
 * pinch `transform` on the sheet is left alone.
 */
export function usePageTurn(
  sheetRef: RefObject<HTMLElement | null>,
  page: number,
  painted: boolean,
) {
  const shownPage = useRef<number | null>(null);
  const running = useRef<Animation | null>(null);

  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    if (!painted || !sheet || shownPage.current === page) return;
    const previous = shownPage.current;
    shownPage.current = page;
    if (typeof sheet.animate !== 'function') return;

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    running.current?.cancel();

    if (previous === null) {
      running.current = sheet.animate(
        reduce
          ? [{ opacity: 0 }, { opacity: 1 }]
          : [
              { opacity: 0, scale: '0.985' },
              { opacity: 1, scale: '1' },
            ],
        { duration: reduce ? 160 : 420, easing: EASE },
      );
      return;
    }

    const direction = page > previous ? 1 : -1;
    running.current = sheet.animate(
      reduce
        ? [{ opacity: 0.6 }, { opacity: 1 }]
        : [
            { opacity: 0.4, translate: `${direction * 22}px 0` },
            { opacity: 1, translate: '0 0' },
          ],
      { duration: reduce ? 140 : 300, easing: EASE },
    );
  }, [page, painted, sheetRef]);

  useLayoutEffect(() => () => running.current?.cancel(), []);
}
