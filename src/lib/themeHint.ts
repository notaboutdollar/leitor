import { isTheme, type ThemeName } from './reading.ts';

/**
 * A copy of the theme in localStorage, read synchronously by index.html so the
 * first frame is painted in the reader's theme. IndexedDB stays the source of truth.
 */
export const THEME_HINT_KEY = 'leitor-theme';

type HintStorage = Pick<Storage, 'getItem' | 'setItem'>;

function browserStorage(): HintStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readThemeHint(storage: HintStorage | null = browserStorage()): ThemeName | null {
  try {
    const value = storage?.getItem(THEME_HINT_KEY);
    return isTheme(value) ? value : null;
  } catch {
    return null;
  }
}

export function writeThemeHint(
  theme: ThemeName,
  storage: HintStorage | null = browserStorage(),
): void {
  try {
    storage?.setItem(THEME_HINT_KEY, theme);
  } catch {
    // Private mode or a full quota: the next launch starts in the default theme.
  }
}
