import { describe, expect, it } from 'vitest';
import {
  clampFontSize,
  defaultFontSize,
  DEFAULT_FONT_SIZE,
  nextLineSpacing,
  readReaderPrefs,
  stepFontSize,
  writeReaderPrefs,
} from './readerPrefs.ts';

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

describe('font size', () => {
  it('snaps to a known step and walks the scale', () => {
    expect(clampFontSize(21)).toBe(20);
    expect(clampFontSize(Number.NaN)).toBe(DEFAULT_FONT_SIZE);
    expect(stepFontSize(16, 'out')).toBe(16);
    expect(stepFontSize(20, 'in')).toBe(22);
    expect(stepFontSize(32, 'in')).toBe(32);
    expect(stepFontSize(32, 'out')).toBe(28);
  });
});

describe('reader prefs', () => {
  it('returns defaults when storage is empty or corrupt', () => {
    expect(readReaderPrefs(memory())).toEqual({
      viewMode: null,
      fontSize: DEFAULT_FONT_SIZE,
      spacing: 'normal',
      fontSizeSet: false,
    });
    expect(readReaderPrefs(memory({ 'leitor-reader': '{not json' }))).toEqual({
      viewMode: null,
      fontSize: DEFAULT_FONT_SIZE,
      spacing: 'normal',
      fontSizeSet: false,
    });
    expect(defaultFontSize(390)).toBe(20);
    expect(defaultFontSize(1024)).toBe(22);
  });

  it('persists the mode, font size, and spacing the reader writes', () => {
    const storage = memory();
    writeReaderPrefs({ viewMode: 'text', fontSize: 28, spacing: 'loose' }, storage);
    expect(readReaderPrefs(storage)).toEqual({
      viewMode: 'text',
      fontSize: 28,
      spacing: 'loose',
      fontSizeSet: true,
    });
    expect(nextLineSpacing('loose')).toBe('tight');
    expect(nextLineSpacing('tight')).toBe('normal');
  });
});
