import { describe, expect, it } from 'vitest';
import {
  bookCountLabel,
  clampOffset,
  clampPage,
  clampZoom,
  continueReading,
  COVER_TONES,
  coverTone,
  describeOpenError,
  displayTitle,
  fitPage,
  renderPixelRatio,
  monogram,
  pageOverflows,
  progressPercent,
  remainingPagesLabel,
  stepZoom,
  bookmarkDateLabel,
  bookmarkSnippet,
  sanitizeBookmarks,
  toggleBookmark,
} from './reading.ts';

describe('progressPercent', () => {
  it('stays at zero until the book is opened', () => {
    expect(progressPercent(4, 6, false)).toBe(0);
  });

  it('uses the current page over the page count', () => {
    expect(progressPercent(1, 6, true)).toBe(17);
    expect(progressPercent(3, 6, true)).toBe(50);
    expect(progressPercent(6, 6, true)).toBe(100);
  });

  it('clamps an out-of-range page and treats a single page as done', () => {
    expect(progressPercent(40, 6, true)).toBe(100);
    expect(progressPercent(1, 1, true)).toBe(100);
    expect(progressPercent(1, 0, true)).toBe(0);
  });
});

describe('clampPage', () => {
  it('rounds and keeps the page inside the book', () => {
    expect(clampPage(1.4, 10)).toBe(1);
    expect(clampPage(1.5, 10)).toBe(2);
    expect(clampPage(0, 10)).toBe(1);
    expect(clampPage(12, 10)).toBe(10);
    expect(clampPage(Number.NaN, 10)).toBe(1);
    expect(clampPage(3, 0)).toBe(1);
  });
});

describe('bookmarks', () => {
  it('adds, removes, dedupes, and sorts, keeping a snippet and date', () => {
    const added = toggleBookmark([3], 1, 6, { snippet: 'The beginning of the chapter.', createdAt: 1000 });
    expect(added).toEqual([
      { page: 1, snippet: 'The beginning of the chapter.', createdAt: 1000 },
      { page: 3, snippet: '', createdAt: 0 },
    ]);
    expect(toggleBookmark(added, 3, 6)).toEqual([
      { page: 1, snippet: 'The beginning of the chapter.', createdAt: 1000 },
    ]);
    expect(toggleBookmark([5], 0, 6).map((item) => item.page)).toEqual([1, 5]);
    expect(toggleBookmark([2], 9, 4).map((item) => item.page)).toEqual([2, 4]);
  });

  it('migrates plain page numbers and trims a long snippet', () => {
    const migrated = sanitizeBookmarks([4, 1, 1, { page: 2, snippet: '  Hello   world  ', createdAt: 9 }], 6);
    expect(migrated.map((item) => item.page)).toEqual([1, 2, 4]);
    expect(migrated[1]).toMatchObject({ snippet: 'Hello world', createdAt: 9 });
    const long = 'word '.repeat(80);
    expect(bookmarkSnippet(long).endsWith('…')).toBe(true);
    expect(bookmarkSnippet(long).length).toBeLessThanOrEqual(140);
    expect(bookmarkSnippet('  short note  ')).toBe('short note');
  });

  it('labels bookmark dates in Portuguese', () => {
    const noon = new Date('2026-11-30T12:00:00-03:00').getTime();
    expect(bookmarkDateLabel(noon, noon)).toBe('Hoje');
    expect(bookmarkDateLabel(noon - 24 * 60 * 60 * 1000, noon)).toBe('Ontem');
    expect(bookmarkDateLabel(0, noon)).toBe('');
  });
});

describe('zoom', () => {
  it('clamps and steps without leaving the fit-to-max range', () => {
    expect(clampZoom(1.236)).toBe(1.24);
    expect(clampZoom(0.2)).toBe(1);
    expect(clampZoom(8)).toBe(3);
    expect(clampZoom(Number.NaN)).toBe(1);
    expect(stepZoom(1, 'out')).toBe(1);
    expect(stepZoom(1, 'in')).toBe(1.25);
    expect(stepZoom(1.1, 'in')).toBe(1.35);
    expect(stepZoom(3, 'in')).toBe(3);
  });
});

describe('displayTitle', () => {
  it('prefers metadata and otherwise uses the file name', () => {
    expect(displayTitle('  Guia de leitura  ', 'notas.pdf')).toBe('Guia de leitura');
    expect(displayTitle('', 'notas.PDF')).toBe('notas');
    expect(displayTitle(null, 'relatorio.pdf')).toBe('relatorio');
    expect(displayTitle('\0\0', '   ')).toBe('Sem título');
  });
});

describe('labels', () => {
  it('pluralizes the shelf and picks a monogram', () => {
    expect(bookCountLabel(0)).toBe('Nenhum livro');
    expect(bookCountLabel(1)).toBe('1 livro');
    expect(bookCountLabel(2)).toBe('2 livros');
    expect(monogram('guia')).toBe('G');
    expect(monogram('  épico')).toBe('É');
    expect(monogram('   ')).toBe('L');
  });

  it('counts the pages left after the current one', () => {
    expect(remainingPagesLabel(3, 6)).toBe('3 páginas restantes');
    expect(remainingPagesLabel(5, 6)).toBe('1 página restante');
    expect(remainingPagesLabel(6, 6)).toBe('Última página');
    expect(remainingPagesLabel(40, 6)).toBe('Última página');
    expect(remainingPagesLabel(1, 1)).toBe('Última página');
    expect(remainingPagesLabel(0, 120)).toBe('119 páginas restantes');
  });
});

describe('continueReading', () => {
  it('picks the most recently read opened book', () => {
    const books = [
      { id: 'new', opened: false, lastReadAt: 0 },
      { id: 'old', opened: true, lastReadAt: 10 },
      { id: 'recent', opened: true, lastReadAt: 30 },
      { id: 'mid', opened: true, lastReadAt: 20 },
    ];
    expect(continueReading(books)?.id).toBe('recent');
  });

  it('falls back to the first opened book without timestamps, and to null', () => {
    const legacy = [
      { id: 'a', opened: false, lastReadAt: 0 },
      { id: 'b', opened: true, lastReadAt: 0 },
      { id: 'c', opened: true, lastReadAt: 0 },
    ];
    expect(continueReading(legacy)?.id).toBe('b');
    expect(continueReading([{ id: 'a', opened: false, lastReadAt: 0 }])).toBeNull();
    expect(continueReading([])).toBeNull();
  });
});

describe('coverTone', () => {
  it('is stable and stays within the palette', () => {
    expect(coverTone('Guia de leitura')).toBe(coverTone('Guia de leitura'));
    for (const title of ['', 'A', 'Memórias', 'Atlas das nuvens', 'Ω']) {
      const tone = coverTone(title);
      expect(Number.isInteger(tone)).toBe(true);
      expect(tone).toBeGreaterThanOrEqual(0);
      expect(tone).toBeLessThan(COVER_TONES);
    }
  });
});

describe('fitPage', () => {
  const page = { pageWidth: 100, pageHeight: 200, viewWidth: 500, viewHeight: 500, padding: 0 };

  it('fits the limiting side and grows with zoom', () => {
    expect(fitPage({ ...page, zoom: 1 })).toEqual({ scale: 2.5, cssWidth: 250, cssHeight: 500 });
    expect(fitPage({ ...page, zoom: 2 })).toEqual({ scale: 5, cssWidth: 500, cssHeight: 1000 });
  });

  it('reserves padding and ignores zoom below fit', () => {
    expect(fitPage({ ...page, padding: 50, zoom: 1 })).toEqual({
      scale: 2,
      cssWidth: 200,
      cssHeight: 400,
    });
    expect(fitPage({ ...page, zoom: 0.4 }).cssWidth).toBe(250);
  });
});

describe('pan limits', () => {
  it('clamps the offset and reports when the page no longer fits', () => {
    expect(clampOffset({ x: 1000, y: -1000 }, 200, 100, 100, 100)).toEqual({ x: 50, y: 0 });
    expect(clampOffset({ x: 12, y: 8 }, 80, 80, 100, 100)).toEqual({ x: 0, y: 0 });
    expect(clampOffset({ x: Number.NaN, y: 4 }, 200, 200, 100, 100)).toEqual({ x: 0, y: 4 });
    expect(pageOverflows(200, 100, 100, 100)).toBe(true);
    expect(pageOverflows(100, 100, 100, 100)).toBe(false);
    // A zoomed page in an inset stage (bars visible) must be able to travel
    // far enough for its edges to clear the bars. Using the full shell height
    // would stop short and leave the bottom hidden.
    const zoomed = 1000;
    const stage = 500;
    const shell = 700;
    expect(clampOffset({ x: 0, y: -1000 }, 400, zoomed, 400, stage).y).toBe(-250);
    expect(clampOffset({ x: 0, y: -1000 }, 400, zoomed, 400, shell).y).toBe(-150);
    expect(pageOverflows(400, zoomed, 400, stage)).toBe(true);
  });
});

describe('describeOpenError', () => {
  it('names password, invalid, quota, and generic failures', () => {
    expect(describeOpenError({ name: 'PasswordException' }, 'a.pdf')).toBe(
      '“a.pdf” está protegido por senha.',
    );
    expect(describeOpenError({ name: 'InvalidPDFException' }, 'a.pdf')).toBe(
      '“a.pdf” não parece um PDF válido.',
    );
    expect(describeOpenError({ name: 'QuotaExceededError' }, 'a.pdf')).toBe(
      'Sem espaço livre neste aparelho para salvar o PDF.',
    );
    expect(describeOpenError(new Error('nope'), 'a.pdf')).toBe('Não foi possível abrir “a.pdf”.');
  });
});

describe('renderPixelRatio', () => {
  it('uses the device ratio up to the cap', () => {
    expect(renderPixelRatio(400, 600, 2)).toBe(2);
    expect(renderPixelRatio(400, 600, 4)).toBe(3);
    expect(renderPixelRatio(400, 600, 0)).toBe(1);
  });

  it('lowers the ratio when the bitmap would be huge', () => {
    expect(renderPixelRatio(8000, 8000, 3)).toBe(1);
    expect(renderPixelRatio(5000, 5000, 3)).toBeLessThan(3);
    expect(renderPixelRatio(5000, 5000, 3)).toBeGreaterThanOrEqual(1);
  });
});
