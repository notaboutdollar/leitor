import { THEMES, type ThemeName } from '../lib/reading.ts';

const LABELS: Record<ThemeName, string> = {
  light: 'Claro',
  sepia: 'Sépia',
  dark: 'Escuro',
};

type ThemePickerProps = {
  theme: ThemeName;
  onTheme: (theme: ThemeName) => void;
  /** `compact` shows only the swatches (names stay available to assistive tech). */
  variant: 'compact' | 'labeled';
};

export function ThemePicker({ theme, onTheme, variant }: ThemePickerProps) {
  const compact = variant === 'compact';
  return (
    <div className={`theme-picker is-${variant}`} role="group" aria-label="Tema de leitura">
      {THEMES.map((id) => (
        <button
          key={id}
          type="button"
          className="swatch"
          data-swatch={id}
          aria-pressed={theme === id}
          title={compact ? LABELS[id] : undefined}
          onClick={() => onTheme(id)}
        >
          <span className="swatch-chip" aria-hidden="true">
            Aa
          </span>
          <span className={compact ? 'sr-only' : 'swatch-label'}>{LABELS[id]}</span>
        </button>
      ))}
    </div>
  );
}
