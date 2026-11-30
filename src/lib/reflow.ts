/** A glyph run from pdf.js getTextContent, in PDF user space (y up). */
export type PdfTextItem = {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  hasEOL?: boolean;
};

export type FlowBlock = { type: 'heading'; text: string } | { type: 'paragraph'; text: string };

const LETTER = /\p{L}/u;
const LETTER_START = /^\p{L}/u;
const LETTER_END = /\p{L}$/u;
const SENTENCE_END = /[.!?…:]\s*$/u;

export function itemsFromTextContent(content: { items?: readonly unknown[] } | null | undefined): PdfTextItem[] {
  const items: PdfTextItem[] = [];
  for (const raw of content?.items ?? []) {
    if (typeof raw !== 'object' || raw === null) continue;
    if (!('str' in raw) || !('transform' in raw)) continue;
    const str = typeof raw.str === 'string' ? raw.str : '';
    const transform = raw.transform;
    if (!Array.isArray(transform) || transform.length < 6) continue;
    const x = Number(transform[4]);
    const y = Number(transform[5]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const width = Number('width' in raw ? raw.width : 0);
    const fontHeight = Math.hypot(Number(transform[2]) || 0, Number(transform[3]) || 0);
    const fontWidth = Math.hypot(Number(transform[0]) || 0, Number(transform[1]) || 0);
    const reported = Number('height' in raw ? raw.height : 0);
    const height = [fontHeight, fontWidth, reported].find((value) => value > 0) ?? 1;
    const hasEOL = 'hasEOL' in raw && Boolean(raw.hasEOL);
    items.push({
      str,
      x,
      y,
      width: Number.isFinite(width) ? Math.max(0, width) : 0,
      height,
      hasEOL,
    });
  }
  return items;
}

export function reflowPage(items: readonly PdfTextItem[]): FlowBlock[] {
  const lines = clusterLines(items);
  if (lines.length === 0) return [];

  const bodySize = bodyFontSize(lines);
  const lefts = lines.map((line) => line.x);
  const bodyLeft = percentile(lefts, 0.25);
  const rights = lines.map((line) => line.x + line.width);
  const bodyRight = percentile(rights, 0.8);
  const pitches = [];
  for (let index = 1; index < lines.length; index += 1) {
    const prev = lines[index - 1];
    const next = lines[index];
    if (prev && next) pitches.push(prev.y - next.y);
  }
  const compactPitches = pitches.filter((gap) => gap > 0 && gap <= bodySize * 2.2);
  const linePitch = median(compactPitches) || bodySize * 1.2;

  const usable = lines.filter((line, index) => !isRunningMatter(line, index, lines.length, bodySize));
  if (usable.length === 0) return [];

  const blocks: FlowBlock[] = [];
  let current: FlowBlock | null = null;

  const flush = () => {
    if (!current) return;
    const text = tidy(current.text);
    if (text) blocks.push({ type: current.type, text });
    current = null;
  };

  for (let index = 0; index < usable.length; index += 1) {
    const line = usable[index];
    if (!line) continue;
    const text = line.text;
    if (!text) continue;
    const heading = isHeading(line, bodySize, text);

    if (heading) {
      flush();
      blocks.push({ type: 'heading', text: tidy(text) });
      continue;
    }

    if (!current) {
      current = { type: 'paragraph', text };
      continue;
    }

    const previous = usable[index - 1];
    const gap = previous ? previous.y - line.y : 0;
    const indented = line.x - bodyLeft > bodySize * 1.2;
    const shortPrevious =
      previous != null && bodyRight - (previous.x + previous.width) > Math.max(bodySize * 2.4, (bodyRight - bodyLeft) * 0.18);
    const hyphenated = endsWithBreakHyphen(current.text);

    const newParagraph =
      !hyphenated &&
      (gap > linePitch * 1.45 ||
        gap > bodySize * 1.75 ||
        (indented && (!previous || SENTENCE_END.test(previous.text) || shortPrevious)) ||
        (shortPrevious && SENTENCE_END.test(current.text)));

    if (newParagraph) {
      flush();
      current = { type: 'paragraph', text };
    } else {
      current = { type: 'paragraph', text: joinLines(current.text, text) };
    }
  }

  flush();
  return blocks.filter((block) => block.text.length > 0);
}

export function pageHasText(blocks: readonly FlowBlock[]): boolean {
  let letters = 0;
  for (const block of blocks) {
    for (const char of block.text) {
      if (LETTER.test(char)) {
        letters += 1;
        if (letters >= 8) return true;
      }
    }
  }
  return false;
}

export function letterCount(blocks: readonly FlowBlock[]): number {
  let letters = 0;
  for (const block of blocks) {
    for (const char of block.text) if (LETTER.test(char)) letters += 1;
  }
  return letters;
}

type Line = { text: string; x: number; y: number; width: number; fontSize: number };

function clusterLines(items: readonly PdfTextItem[]): Line[] {
  const useful = items
    .map((item) => ({ ...item, str: item.str.replace(/\u00a0/g, ' ') }))
    .filter((item) => item.str.length > 0 || item.hasEOL);
  useful.sort((a, b) => b.y - a.y || a.x - b.x);

  const lines: PdfTextItem[][] = [];
  for (const item of useful) {
    const last = lines[lines.length - 1];
    const anchor = last?.[0];
    const threshold = Math.max(1.2, (anchor ? Math.max(anchor.height, item.height) : item.height) * 0.55);
    if (anchor && Math.abs(anchor.y - item.y) <= threshold) last.push(item);
    else lines.push([item]);
  }

  return lines
    .map((group) => {
      group.sort((a, b) => a.x - b.x);
      const text = joinItems(group);
      const first = group[0];
      const last = group[group.length - 1];
      if (!first || !last || !text) return null;
      const fontSize = median(group.map((item) => item.height)) || first.height;
      const right = Math.max(...group.map((item) => item.x + item.width), first.x);
      return {
        text,
        x: first.x,
        y: first.y,
        width: Math.max(0, right - first.x),
        fontSize,
      };
    })
    .filter((line): line is Line => line != null);
}

function joinItems(items: readonly PdfTextItem[]): string {
  let text = '';
  let right = Number.NEGATIVE_INFINITY;
  let size = items[0]?.height || 1;
  for (const item of items) {
    const piece = item.str;
    if (!piece) {
      if (item.hasEOL) text = text.trimEnd();
      continue;
    }
    if (text) {
      const gap = item.x - right;
      const needsSpace = gap > size * 0.18 && !/\s$/.test(text) && !/^\s/.test(piece);
      if (needsSpace) text += ' ';
    }
    text += piece;
    right = item.x + item.width;
    if (item.height > 0) size = item.height;
  }
  return tidy(text);
}

export function joinLines(left: string, right: string): string {
  const start = left.replace(/\s+$/u, '');
  const end = right.replace(/^\s+/u, '');
  if (!start) return end;
  if (!end) return start;
  if (endsWithBreakHyphen(start) && LETTER_START.test(end)) {
    return start.replace(/[-\u00ad]$/u, '') + end;
  }
  if (/\s$/.test(left) || /^\s/.test(right)) return `${start} ${end}`;
  return `${start} ${end}`;
}

function endsWithBreakHyphen(text: string): boolean {
  const trimmed = text.replace(/\s+$/u, '');
  if (trimmed.endsWith('\u00ad')) return true;
  if (!trimmed.endsWith('-')) return false;
  if (/(\s[-]|[–—])$/.test(trimmed)) return false;
  return LETTER_END.test(trimmed.slice(0, -1));
}

function isHeading(line: Line, bodySize: number, text: string): boolean {
  if (text.length > 90) return false;
  const words = text.split(/\s+/).length;
  if (line.fontSize >= bodySize * 1.22) return words <= 16 || line.fontSize >= bodySize * 1.45;
  return line.fontSize >= bodySize * 1.08 && words <= 6 && text.length <= 48 && LETTER_START.test(text);
}

/** Completes a word hyphenated at the very end of this page using the next page. */
export function stitchBrokenEnd(blocks: FlowBlock[], nextPage: FlowBlock[]): FlowBlock[] {
  if (blocks.length === 0 || nextPage.length === 0) return blocks;
  const last = blocks[blocks.length - 1];
  const first = nextPage[0];
  if (!last || !first || !endsWithBreakHyphen(last.text)) return blocks;
  const remainder = first.text.split(/\s+/)[0] ?? '';
  const word = remainder.replace(/^[^\p{L}\p{M}]+/u, '').replace(/[^\p{L}\p{M}-]+$/u, '');
  if (!word || !LETTER_START.test(word)) return blocks;
  return blocks.map((block, index) =>
    index === blocks.length - 1 ? { ...block, text: joinLines(block.text, word) } : block,
  );
}

function isRunningMatter(line: Line, index: number, total: number, bodySize: number): boolean {
  const isolated = /^\d{1,4}$/.test(line.text) || /^(página\s+)?\d{1,4}(\s+de\s+\d{1,4})?$/i.test(line.text);
  if (!isolated) return false;
  const edge = index === 0 || index === total - 1;
  return edge && line.fontSize <= bodySize * 1.15;
}

function tidy(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}


function bodyFontSize(lines: readonly Line[]): number {
  const samples: number[] = [];
  for (const line of lines) {
    const weight = Math.max(1, line.text.length);
    for (let i = 0; i < weight; i += 1) samples.push(line.fontSize);
  }
  return percentile(samples, 0.5) || median(lines.map((line) => line.fontSize)) || 12;
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const a = sorted[mid];
  const b = sorted[mid - 1];
  if (sorted.length % 2 === 1) return a ?? 0;
  return ((a ?? 0) + (b ?? 0)) / 2;
}

function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * p)));
  return sorted[index] ?? 0;
}
