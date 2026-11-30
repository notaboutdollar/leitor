import type { CSSProperties } from 'react';
import {
  IconBack,
  IconBookmark,
  IconCompress,
  IconExpand,
  IconMarks,
  IconMinus,
  IconPlus,
  IconSpacing,
  IconTrash,
} from './Icons.tsx';
import { ThemePicker } from './ThemePicker.tsx';
import {
  FONT_SIZES,
  spacingLabel,
  type LineSpacing,
  type ViewMode,
} from '../lib/readerPrefs.ts';
import {
  MAX_ZOOM,
  MIN_ZOOM,
  bookmarkDateLabel,
  progressPercent,
  remainingPagesLabel,
  type Bookmark,
  type ThemeName,
} from '../lib/reading.ts';

type ReaderChromeProps = {
  visible: boolean;
  title: string;
  page: number;
  pageCount: number;
  zoom: number;
  theme: ThemeName;
  bookmarked: boolean;
  bookmarks: Bookmark[];
  marksOpen: boolean;
  mode: ViewMode;
  fontSize: number;
  spacing: LineSpacing;
  fullscreenSupported: boolean;
  fullscreen: boolean;
  onBack: () => void;
  onTheme: (theme: ThemeName) => void;
  onZoom: (direction: 'in' | 'out') => void;
  onPage: (page: number) => void;
  onToggleBookmark: () => void;
  onToggleMarks: () => void;
  onJump: (page: number) => void;
  onRemoveBookmark: (page: number) => void;
  onMode: (mode: ViewMode) => void;
  onFontSize: (direction: 'in' | 'out') => void;
  onSpacing: () => void;
  onFullscreen: () => void;
};

export function ReaderChrome({
  visible,
  title,
  page,
  pageCount,
  zoom,
  theme,
  bookmarked,
  bookmarks,
  marksOpen,
  mode,
  fontSize,
  spacing,
  fullscreenSupported,
  fullscreen,
  onBack,
  onTheme,
  onZoom,
  onPage,
  onToggleBookmark,
  onToggleMarks,
  onJump,
  onRemoveBookmark,
  onMode,
  onFontSize,
  onSpacing,
  onFullscreen,
}: ReaderChromeProps) {
  const percent = progressPercent(page, pageCount, true);
  const ratio = pageCount > 1 ? (page - 1) / (pageCount - 1) : 1;
  const minFont = fontSize <= FONT_SIZES[0]!;
  const maxFont = fontSize >= FONT_SIZES[FONT_SIZES.length - 1]!;

  return (
    <>
      <header className="topbar bar" inert={!visible}>
        <button type="button" className="back" onClick={onBack} aria-label="Voltar à biblioteca">
          <IconBack />
          <span className="back-label">Biblioteca</span>
        </button>
        <h1 className="reader-title">{title}</h1>
        <button
          type="button"
          className={bookmarked ? 'icon-btn bookmark is-on' : 'icon-btn bookmark'}
          aria-pressed={bookmarked}
          aria-label="Marcar página"
          title="Marcar página"
          onClick={onToggleBookmark}
        >
          <IconBookmark filled={bookmarked} />
          <span className="bookmark-label">{bookmarked ? 'Marcada' : 'Marcar'}</span>
        </button>
      </header>
      <footer className="bottombar bar" inert={!visible}>
        <div className="bar-inner">
          {marksOpen && (
            <div className="marks">
              <div className="marks-head">
                <h2>Marcadores</h2>
                <button type="button" className="text-btn" onClick={onToggleMarks}>
                  Fechar
                </button>
              </div>
              {bookmarks.length === 0 ? (
                <p className="marks-empty">
                  Nenhum marcador ainda. Toque em <strong>Marcar página</strong>, no alto à direita,
                  para guardar esta página e voltar a ela depois.
                </p>
              ) : (
                <ul className="marks-scroll">
                  {bookmarks.map((item) => (
                    <li key={item.page} className="mark-row">
                      <button
                        type="button"
                        className="mark-item"
                        aria-current={item.page === page ? 'page' : undefined}
                        onClick={() => onJump(item.page)}
                      >
                        <IconBookmark filled className="icon mark-icon" />
                        <span className="mark-body">
                          <span className="mark-page">Página {item.page}</span>
                          {item.snippet ? <span className="mark-snippet">{item.snippet}</span> : null}
                          <span className="mark-meta">
                            {bookmarkDateLabel(item.createdAt)
                              ? `${bookmarkDateLabel(item.createdAt)} · `
                              : ''}
                            {progressPercent(item.page, pageCount, true)}%
                          </span>
                        </span>
                      </button>
                      <button
                        type="button"
                        className="icon-btn mark-remove"
                        aria-label={`Remover marcador da página ${item.page}`}
                        onClick={() => onRemoveBookmark(item.page)}
                      >
                        <IconTrash />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <div className="progress-head">
            <p className="page-now">
              <span className="page-label">Página</span>{' '}
              <span className="page-count">
                {page} de {pageCount}
              </span>
            </p>
            <p className="page-left">
              <span className="page-pct">{percent}%</span>
              <span className="page-dot" aria-hidden="true">
                ·
              </span>
              <span>{remainingPagesLabel(page, pageCount)}</span>
            </p>
          </div>
          <input
            className="scrub"
            type="range"
            min={1}
            max={Math.max(pageCount, 1)}
            step={1}
            value={page}
            disabled={pageCount <= 1}
            aria-label="Ir para a página"
            aria-valuetext={`${page} de ${pageCount}`}
            style={{ '--ratio': ratio } as CSSProperties}
            onChange={(event) => onPage(Number(event.target.value))}
          />
          <div className="tools">
            <ThemePicker theme={theme} onTheme={onTheme} variant="compact" />
            <div className="mode-toggle" role="group" aria-label="Modo de leitura">
              <button type="button" aria-pressed={mode === 'text'} onClick={() => onMode('text')}>
                Texto
              </button>
              <button type="button" aria-pressed={mode === 'page'} onClick={() => onMode('page')}>
                Página
              </button>
            </div>
            <div className="tools-end">
              {mode === 'text' ? (
                <>
                  <div className="zoom type-zoom" role="group" aria-label="Tamanho do texto">
                    <button
                      type="button"
                      aria-label="Diminuir texto"
                      disabled={minFont}
                      onClick={() => onFontSize('out')}
                    >
                      <span className="type-mark is-small">A−</span>
                    </button>
                    <span className="zoom-readout">{fontSize}</span>
                    <button
                      type="button"
                      aria-label="Aumentar texto"
                      disabled={maxFont}
                      onClick={() => onFontSize('in')}
                    >
                      <span className="type-mark is-large">A+</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Espaçamento entre linhas, atual: ${spacingLabel(spacing)}`}
                    title={spacingLabel(spacing)}
                    onClick={onSpacing}
                  >
                    <IconSpacing />
                  </button>
                </>
              ) : (
                <div className="zoom" role="group" aria-label="Zoom">
                  <button
                    type="button"
                    aria-label="Diminuir zoom"
                    disabled={zoom <= MIN_ZOOM}
                    onClick={() => onZoom('out')}
                  >
                    <IconMinus />
                  </button>
                  <span className="zoom-readout">{Math.round(zoom * 100)}%</span>
                  <button
                    type="button"
                    aria-label="Aumentar zoom"
                    disabled={zoom >= MAX_ZOOM}
                    onClick={() => onZoom('in')}
                  >
                    <IconPlus />
                  </button>
                </div>
              )}
              {fullscreenSupported && (
                <button
                  type="button"
                  className="icon-btn"
                  aria-pressed={fullscreen}
                  aria-label={fullscreen ? 'Sair da tela inteira' : 'Tela inteira'}
                  onClick={onFullscreen}
                >
                  {fullscreen ? <IconCompress /> : <IconExpand />}
                </button>
              )}
              <button
                type="button"
                className="icon-btn marks-btn"
                aria-expanded={marksOpen}
                aria-label="Marcadores"
                onClick={onToggleMarks}
              >
                <IconMarks />
                {bookmarks.length > 0 && <span className="count">{bookmarks.length}</span>}
              </button>
            </div>
          </div>
        </div>
      </footer>
    </>
  );
}
