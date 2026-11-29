import { describe, expect, it } from 'vitest';
import { readThemeHint, THEME_HINT_KEY, writeThemeHint } from './themeHint.ts';

function fakeStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

describe('theme hint', () => {
  it('round-trips a valid theme and ignores anything else', () => {
    const storage = fakeStorage();
    expect(readThemeHint(storage)).toBeNull();
    writeThemeHint('sepia', storage);
    expect(storage.getItem(THEME_HINT_KEY)).toBe('sepia');
    expect(readThemeHint(storage)).toBe('sepia');
    expect(readThemeHint(fakeStorage({ [THEME_HINT_KEY]: 'blue' }))).toBeNull();
  });

  it('survives a missing or throwing storage', () => {
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('full');
      },
    };
    expect(readThemeHint(broken)).toBeNull();
    expect(() => writeThemeHint('dark', broken)).not.toThrow();
    expect(readThemeHint(null)).toBeNull();
    expect(readThemeHint()).toBeNull();
  });
});
