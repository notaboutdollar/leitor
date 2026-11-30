export const MIN_ZOOM = 1;
export const MAX_ZOOM = 3;
export const ZOOM_STEP = 0.25;

export const THEMES = ['light', 'sepia', 'dark'] as const;
export type ThemeName = (typeof THEMES)[number];

export type FittedPage = {
  scale: number;
  cssWidth: number;
  cssHeight: number;
};

export function isTheme(value: unknown): value is ThemeName {
  return typeof value === 'string' && (THEMES as readonly string[]).includes(value);
}

export function clampPage(page: number, pageCount: number): number {
  if (pageCount <= 0 || !Number.isFinite(page)) return 1;
  return Math.min(pageCount, Math.max(1, Math.round(page)));
}

/** Share of the book already reached. Unopened books stay at 0. */
export function progressPercent(lastPage: number, pageCount: number, opened: boolean): number {
  if (!opened || pageCount <= 0) return 0;
  return Math.round((clampPage(lastPage, pageCount) / pageCount) * 100);
}

export type Bookmark = {
  page: number;
  snippet: string;
  createdAt: number;
};

export type BookmarkInput = Bookmark | number;

export function bookmarkSnippet(text: string, max = 140): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return '';
  if (normalized.length <= max) return normalized;
  const cut = normalized.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  const head = (space >= 48 ? cut.slice(0, space) : cut).trim();
  return `${head}…`;
}

export function bookmarkDateLabel(createdAt: number, now = Date.now()): string {
  if (!Number.isFinite(createdAt) || createdAt <= 0) return '';
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return '';
  const startToday = new Date(now);
  startToday.setHours(0, 0, 0, 0);
  const startYesterday = new Date(startToday);
  startYesterday.setDate(startYesterday.getDate() - 1);
  if (date >= startToday) return 'Hoje';
  if (date >= startYesterday) return 'Ontem';
  return date.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' });
}

export function isPageBookmarked(bookmarks: readonly Bookmark[], page: number): boolean {
  return bookmarks.some((item) => item.page === page);
}

export function sanitizeBookmarks(
  bookmarks: readonly unknown[],
  pageCount: number,
  now = 0,
): Bookmark[] {
  const byPage = new Map<number, Bookmark>();
  for (const raw of bookmarks) {
    const item = normalizeBookmark(raw, pageCount, now);
    if (!item) continue;
    const existing = byPage.get(item.page);
    if (!existing) {
      byPage.set(item.page, item);
      continue;
    }
    byPage.set(item.page, {
      page: item.page,
      snippet: existing.snippet || item.snippet,
      createdAt:
        existing.createdAt > 0 && item.createdAt > 0
          ? Math.min(existing.createdAt, item.createdAt)
          : existing.createdAt || item.createdAt,
    });
  }
  return [...byPage.values()].sort((a, b) => a.page - b.page);
}

export function toggleBookmark(
  bookmarks: readonly unknown[],
  page: number,
  pageCount: number,
  extra: { snippet?: string; createdAt?: number } = {},
): Bookmark[] {
  const target = clampPage(page, pageCount);
  const createdAt = Number.isFinite(extra.createdAt) ? (extra.createdAt as number) : 0;
  const current = sanitizeBookmarks(bookmarks, pageCount);
  if (current.some((item) => item.page === target)) {
    return current.filter((item) => item.page !== target);
  }
  return sanitizeBookmarks([...current, { page: target, snippet: extra.snippet ?? '', createdAt }], pageCount);
}

function normalizeBookmark(value: unknown, pageCount: number, now: number): Bookmark | null {
  if (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) {
    const page = Number(value);
    if (!Number.isFinite(page)) return null;
    return { page: clampPage(page, pageCount), snippet: '', createdAt: now };
  }
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  if (!Number.isFinite(Number(record.page))) return null;
  const snippet = typeof record.snippet === 'string' ? record.snippet.replace(/\s+/g, ' ').trim() : '';
  return {
    page: clampPage(Number(record.page), pageCount),
    snippet: snippet.slice(0, 200),
    createdAt: Number.isFinite(Number(record.createdAt)) ? Number(record.createdAt) : now,
  };
}

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  const rounded = Math.round(zoom * 100) / 100;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, rounded));
}

export function stepZoom(zoom: number, direction: 'in' | 'out'): number {
  const delta = direction === 'in' ? ZOOM_STEP : -ZOOM_STEP;
  return clampZoom(clampZoom(zoom) + delta);
}

export function displayTitle(metadataTitle: string | null | undefined, fileName: string): string {
  const fromMeta = metadataTitle?.replaceAll('\0', '').trim();
  if (fromMeta) return fromMeta;
  const fromFile = fileName.replace(/\.pdf$/i, '').trim();
  return fromFile || 'Sem título';
}

export function bookCountLabel(count: number): string {
  if (count <= 0) return 'Nenhum livro';
  if (count === 1) return '1 livro';
  return `${count} livros`;
}

export function monogram(title: string): string {
  const letter = title.trim().charAt(0).toLocaleUpperCase('pt-BR');
  return letter || 'L';
}

/** Pages after the current one, phrased for the progress bar. */
export function remainingPagesLabel(page: number, pageCount: number): string {
  const left = Math.max(0, pageCount - clampPage(page, pageCount));
  if (left === 0) return 'Última página';
  if (left === 1) return '1 página restante';
  return `${left} páginas restantes`;
}

/** The most recently read book, or null when nothing has been opened yet. */
export function continueReading<T extends { opened: boolean; lastReadAt: number }>(
  books: readonly T[],
): T | null {
  let latest: T | null = null;
  for (const book of books) {
    if (!book.opened) continue;
    if (!latest || book.lastReadAt > latest.lastReadAt) latest = book;
  }
  return latest;
}

export const COVER_TONES = 5;

/** Stable color slot for a book drawn without a cover image. */
export function coverTone(title: string): number {
  let hash = 0;
  for (const char of title) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  return hash % COVER_TONES;
}

export function fitPage(input: {
  pageWidth: number;
  pageHeight: number;
  viewWidth: number;
  viewHeight: number;
  zoom: number;
  padding: number;
}): FittedPage {
  const pageWidth = Math.max(input.pageWidth, 1);
  const pageHeight = Math.max(input.pageHeight, 1);
  const availableWidth = Math.max(1, input.viewWidth - input.padding * 2);
  const availableHeight = Math.max(1, input.viewHeight - input.padding * 2);
  const scale = Math.min(availableWidth / pageWidth, availableHeight / pageHeight) * clampZoom(input.zoom);
  const cssWidth = Math.max(1, Math.round(pageWidth * scale));
  const cssHeight = Math.max(1, Math.round(cssWidth * (pageHeight / pageWidth)));
  return { scale, cssWidth, cssHeight };
}

export function clampOffset(
  offset: { x: number; y: number },
  cssWidth: number,
  cssHeight: number,
  viewWidth: number,
  viewHeight: number,
): { x: number; y: number } {
  const maxX = Math.max(0, (cssWidth - viewWidth) / 2);
  const maxY = Math.max(0, (cssHeight - viewHeight) / 2);
  return {
    x: clampNumber(offset.x, -maxX, maxX),
    y: clampNumber(offset.y, -maxY, maxY),
  };
}

export function pageOverflows(
  cssWidth: number,
  cssHeight: number,
  viewWidth: number,
  viewHeight: number,
): boolean {
  return cssWidth > viewWidth + 2 || cssHeight > viewHeight + 2;
}

export function describeOpenError(error: unknown, fileName: string): string {
  const name =
    typeof error === 'object' && error !== null && 'name' in error ? String(error.name) : '';
  if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED') {
    return 'Sem espaço livre neste aparelho para salvar o PDF.';
  }
  if (name === 'PasswordException') return `“${fileName}” está protegido por senha.`;
  if (name === 'InvalidPDFException') return `“${fileName}” não parece um PDF válido.`;
  return `Não foi possível abrir “${fileName}”.`;
}


export const MAX_RENDER_DPR = 3;
export const MAX_RENDER_EDGE = 8192;
export const MAX_RENDER_PIXELS = 16_777_216;

/** Backing-store multiplier for a page bitmap: device pixels, with a memory cap. */
export function renderPixelRatio(cssWidth: number, cssHeight: number, dpr: number): number {
  const requested = Math.min(MAX_RENDER_DPR, Math.max(1, Number.isFinite(dpr) ? dpr : 1));
  const width = Math.max(1, cssWidth);
  const height = Math.max(1, cssHeight);
  const limit = Math.min(
    requested,
    MAX_RENDER_EDGE / width,
    MAX_RENDER_EDGE / height,
    Math.sqrt(MAX_RENDER_PIXELS / (width * height)),
  );
  return Math.max(1, Math.round(limit * 100) / 100);
}

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(max, Math.max(min, value)) + 0;
}
