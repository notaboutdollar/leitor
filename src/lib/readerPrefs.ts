export const READER_PREFS_KEY = 'leitor-reader';

export const FONT_SIZES = [16, 18, 20, 22, 24, 28, 32] as const;
export const DEFAULT_FONT_SIZE = 20;

export const LINE_SPACINGS = ['tight', 'normal', 'loose'] as const;
export type LineSpacing = (typeof LINE_SPACINGS)[number];
export const DEFAULT_SPACING: LineSpacing = 'normal';

export type ViewMode = 'text' | 'page';

export type ReaderPrefs = {
  viewMode: ViewMode | null;
  fontSize: number;
  spacing: LineSpacing;
  fontSizeSet: boolean;
};

export function defaultFontSize(viewportWidth: number): number {
  return viewportWidth >= 900 ? 22 : DEFAULT_FONT_SIZE;
}

const SPACING_LABELS: Record<LineSpacing, string> = {
  tight: 'Compacto',
  normal: 'Confortável',
  loose: 'Folgado',
};

type HintStorage = Pick<Storage, 'getItem' | 'setItem'>;

function browserStorage(): HintStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function isViewMode(value: unknown): value is ViewMode {
  return value === 'text' || value === 'page';
}

export function isLineSpacing(value: unknown): value is LineSpacing {
  return typeof value === 'string' && (LINE_SPACINGS as readonly string[]).includes(value);
}

export function clampFontSize(size: number): number {
  if (!Number.isFinite(size)) return DEFAULT_FONT_SIZE;
  let closest: number = DEFAULT_FONT_SIZE;
  let best = Infinity;
  for (const step of FONT_SIZES) {
    const delta = Math.abs(step - size);
    if (delta < best) {
      best = delta;
      closest = step;
    }
  }
  return closest;
}

export function stepFontSize(size: number, direction: 'in' | 'out'): number {
  const current = clampFontSize(size);
  const index = FONT_SIZES.indexOf(current as (typeof FONT_SIZES)[number]);
  const next = direction === 'in' ? index + 1 : index - 1;
  return FONT_SIZES[Math.min(FONT_SIZES.length - 1, Math.max(0, next))] ?? current;
}

export function nextLineSpacing(spacing: LineSpacing): LineSpacing {
  const index = LINE_SPACINGS.indexOf(spacing);
  return LINE_SPACINGS[(index + 1) % LINE_SPACINGS.length] ?? DEFAULT_SPACING;
}

export function spacingLabel(spacing: LineSpacing): string {
  return SPACING_LABELS[spacing];
}

export function readReaderPrefs(storage: HintStorage | null = browserStorage()): ReaderPrefs {
  const fallback: ReaderPrefs = {
    viewMode: null,
    fontSize: DEFAULT_FONT_SIZE,
    spacing: DEFAULT_SPACING,
    fontSizeSet: false,
  };
  try {
    const raw = storage?.getItem(READER_PREFS_KEY);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return fallback;
    const record = parsed as Record<string, unknown>;
    const fontSizeSet = record.fontSize != null && record.fontSize !== '';
    return {
      viewMode: isViewMode(record.viewMode) ? record.viewMode : null,
      fontSize: fontSizeSet ? clampFontSize(Number(record.fontSize)) : DEFAULT_FONT_SIZE,
      spacing: isLineSpacing(record.spacing) ? record.spacing : DEFAULT_SPACING,
      fontSizeSet,
    };
  } catch {
    return fallback;
  }
}

export function writeReaderPrefs(
  patch: Partial<ReaderPrefs>,
  storage: HintStorage | null = browserStorage(),
): ReaderPrefs {
  const previous = readReaderPrefs(storage);
  const next: ReaderPrefs = { ...previous, ...patch };
  next.fontSize = clampFontSize(next.fontSize);
  if (patch.fontSize != null) next.fontSizeSet = true;
  if (next.spacing && !isLineSpacing(next.spacing)) next.spacing = DEFAULT_SPACING;
  if (next.viewMode != null && !isViewMode(next.viewMode)) next.viewMode = null;
  try {
    storage?.setItem(READER_PREFS_KEY, JSON.stringify(next));
  } catch {
    // Private mode or a full quota: the next launch uses the defaults.
  }
  return next;
}
