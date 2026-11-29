import { describe, expect, it } from 'vitest';
import {
  bookCountLabel,
  clampOffset,
  clampPage,
  clampZoom,
  describeOpenError,
  displayTitle,
  fitPage,
  monogram,
  pageOverflows,
  progressPercent,
  stepZoom,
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
  it('adds, removes, dedupes, and sorts', () => {
    expect(toggleBookmark([3], 1, 6)).toEqual([1, 3]);
    expect(toggleBookmark([1, 3, 3], 3, 6)).toEqual([1]);
    expect(toggleBookmark([5], 0, 6)).toEqual([1, 5]);
    expect(toggleBookmark([2], 9, 4)).toEqual([2, 4]);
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
