import { IconBack, IconBookmark, IconMarks } from './Icons.tsx';
import { MAX_ZOOM, MIN_ZOOM, progressPercent, type ThemeName } from '../lib/reading.ts';

const THEME_OPTIONS: { id: ThemeName; label: string }[] = [
  { id: 'light', label: 'Claro' },
  { id: 'sepia', label: 'Sépia' },
  { id: 'dark', label: 'Escuro' },
];

type ReaderChromeProps = {
  visible: boolean;
  title: string;
  page: number;
  pageCount: number;
  zoom: number;
  theme: ThemeName;
  bookmarked: boolean;
  bookmarks: number[];
  marksOpen: boolean;
  onBack: () => void;
  onTheme: (theme: ThemeName) => void;
  onZoom: (direction: 'in' | 'out') => void;
  onPage: (page: number) => void;
  onToggleBookmark: () => void;
  onToggleMarks: () => void;
  onJump: (page: number) => void;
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
  onBack,
  onTheme,
  onZoom,
  onPage,
  onToggleBookmark,
  onToggleMarks,
  onJump,
}: ReaderChromeProps) {
  const percent = progressPercent(page, pageCount, true);

  return (
    <>
      <header className="topbar bar" inert={!visible}>
        <button type="button" className="back" onClick={onBack} aria-label="Voltar à biblioteca">
          <IconBack />
          <span>Biblioteca</span>
        </button>
        <h1 className="reader-title">{title}</h1>
        <button
          type="button"
          className={bookmarked ? 'icon-btn is-on' : 'icon-btn'}
          aria-pressed={bookmarked}
          aria-label={bookmarked ? 'Remover marcador' : 'Marcar esta página'}
          onClick={onToggleBookmark}
        >
          <IconBookmark filled={bookmarked} />
        </button>
      </header>
      <footer className="bottombar bar" inert={!visible}>
        {marksOpen && (
          <div className="marks">
            <div className="marks-head">
              <h2>Marcadores</h2>
              <button type="button" onClick={onToggleMarks}>
                Fechar
              </button>
            </div>
            {bookmarks.length === 0 ? (
              <p className="marks-empty">
                Nenhum marcador ainda. Marque a página atual para voltar a ela depois.
              </p>
            ) : (
              <ul className="marks-scroll">
                {bookmarks.map((item) => (
                  <li key={item}>
                    <button
                      type="button"
                      aria-current={item === page ? 'page' : undefined}
                      onClick={() => onJump(item)}
                    >
                      Página {item}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <div className="page-row">
          <p>
            {page} de {pageCount}
          </p>
          <p>{percent}%</p>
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
          onChange={(event) => onPage(Number(event.target.value))}
        />
        <div className="tools">
          <div className="themes" role="group" aria-label="Tema de leitura">
            {THEME_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={theme === option.id}
                onClick={() => onTheme(option.id)}
              >
                {option.label}
              </button>
            ))}
          </div>
          <div className="zoom">
            <button
              type="button"
              aria-label="Diminuir zoom"
              disabled={zoom <= MIN_ZOOM}
              onClick={() => onZoom('out')}
            >
              −
            </button>
            <span className="zoom-readout">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              aria-label="Aumentar zoom"
              disabled={zoom >= MAX_ZOOM}
              onClick={() => onZoom('in')}
            >
              +
            </button>
          </div>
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
      </footer>
    </>
  );
}
