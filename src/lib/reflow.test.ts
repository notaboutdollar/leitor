import { describe, expect, it } from 'vitest';
import {
  itemsFromTextContent,
  joinLines,
  pageHasText,
  reflowPage,
  stitchBrokenEnd,
  type PdfTextItem,
} from './reflow.ts';

function item(str: string, x: number, y: number, width = str.length * 6, height = 12): PdfTextItem {
  return { str, x, y, width, height };
}

describe('joinLines', () => {
  it('repairs a hyphen at the end of a justified line', () => {
    expect(joinLines('observa-', 'ção na margem.')).toBe('observação na margem.');
    expect(joinLines('informa\u00ad', 'ção')).toBe('informação');
  });

  it('keeps a real dash between words', () => {
    expect(joinLines('Rio —', 'a lâmpada')).toBe('Rio — a lâmpada');
    expect(joinLines('seção -', 'notas')).toBe('seção - notas');
  });

  it('joins wrapped lines with a single space', () => {
    expect(joinLines('A leitura começa', 'aqui neste aparelho.')).toBe(
      'A leitura começa aqui neste aparelho.',
    );
  });
});

describe('reflowPage', () => {
  it('joins words on the same baseline and merges wrapped lines', () => {
    const blocks = reflowPage([
      item('A ', 50, 700, 20),
      item('leitura ', 72, 700, 50),
      item('começa', 124, 700, 44),
      item('aqui neste aparelho.', 50, 684, 140),
    ]);
    expect(blocks).toEqual([{ type: 'paragraph', text: 'A leitura começa aqui neste aparelho.' }]);
  });

  it('fixes hyphenation at a line end', () => {
    const blocks = reflowPage([
      item('uma observa-', 50, 500, 90),
      item('ção atenta do rio.', 50, 484, 130),
    ]);
    expect(blocks).toEqual([{ type: 'paragraph', text: 'uma observação atenta do rio.' }]);
  });

  it('starts a new paragraph after a vertical gap', () => {
    const blocks = reflowPage([
      item('Primeiro parágrafo curto.', 50, 700, 200),
      item('Segundo parágrafo depois do espaço.', 50, 640, 240),
    ]);
    expect(blocks).toEqual([
      { type: 'paragraph', text: 'Primeiro parágrafo curto.' },
      { type: 'paragraph', text: 'Segundo parágrafo depois do espaço.' },
    ]);
  });

  it('starts a new paragraph when the next line is indented', () => {
    const blocks = reflowPage([
      item('Fim da ideia no primeiro bloco.', 50, 700, 220),
      item('A linha seguinte abre outro.', 82, 684, 200),
    ]);
    expect(blocks).toEqual([
      { type: 'paragraph', text: 'Fim da ideia no primeiro bloco.' },
      { type: 'paragraph', text: 'A linha seguinte abre outro.' },
    ]);
  });

  it('marks a larger short run as a heading', () => {
    const blocks = reflowPage([
      item('Capítulo 1', 50, 760, 140, 22),
      item('O rio e a lâmpada', 50, 730, 200, 18),
      item('A lâmpada acesa no parapeito acompanhava o rio.', 50, 700, 280, 12),
    ]);
    expect(blocks.map((block) => block.type)).toEqual(['heading', 'heading', 'paragraph']);
    expect(blocks[0]?.text).toBe('Capítulo 1');
    expect(blocks[1]?.text).toBe('O rio e a lâmpada');
  });

  it('drops an isolated page number at the edge of the page', () => {
    const blocks = reflowPage([
      item('12', 300, 820, 16, 10),
      item('O corpo do capítulo começa aqui e segue justificado.', 50, 700, 300, 12),
    ]);
    expect(blocks).toEqual([
      { type: 'paragraph', text: 'O corpo do capítulo começa aqui e segue justificado.' },
    ]);
  });

  it('returns nothing for an empty or scanned page', () => {
    expect(reflowPage([])).toEqual([]);
    expect(reflowPage([item('   ', 50, 700, 10)])).toEqual([]);
    expect(pageHasText([])).toBe(false);
    expect(pageHasText([{ type: 'paragraph', text: '12' }])).toBe(false);
    expect(pageHasText([{ type: 'paragraph', text: 'Observação' }])).toBe(true);
  });
});

describe('itemsFromTextContent', () => {
  it('reads pdf.js items and ignores marked-content noise', () => {
    const items = itemsFromTextContent({
      items: [
        { type: 'beginMarkedContent' },
        { str: 'Olá', width: 24, height: 12, transform: [12, 0, 0, 12, 40, 400], hasEOL: false },
        { str: 'mundo', width: 36, height: 12, transform: [12, 0, 0, 12, 70, 400], hasEOL: true },
      ],
    });
    expect(items).toEqual([
      { str: 'Olá', x: 40, y: 400, width: 24, height: 12, hasEOL: false },
      { str: 'mundo', x: 70, y: 400, width: 36, height: 12, hasEOL: true },
    ]);
  });
});

describe('stitchBrokenEnd', () => {
  it('completes a hyphenated word using the next page', () => {
    const stitched = stitchBrokenEnd(
      [{ type: 'paragraph', text: 'um campo estreito de leitura cer-' }],
      [{ type: 'paragraph', text: 'cado de pedras no meio do terreiro.' }],
    );
    expect(stitched[0]?.text).toBe('um campo estreito de leitura cercado');
  });
});
