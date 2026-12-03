import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { Library } from './components/Library.tsx';
import { IconBookOpen } from './components/Icons.tsx';
import { idbKv } from './lib/idbKv.ts';
import { createLibrary, type BookMeta, type Library as LibraryApi } from './lib/libraryStore.ts';
import type { ThemeName } from './lib/reading.ts';
import { readThemeHint, writeThemeHint } from './lib/themeHint.ts';

const Reader = lazy(() => import('./components/Reader.tsx'));

type Screen = { name: 'library' } | { name: 'reader'; id: string };

export default function App() {
  const [library] = useState<LibraryApi>(() => createLibrary(idbKv));
  const [books, setBooks] = useState<BookMeta[] | null>(null);
  const [theme, setTheme] = useState<ThemeName>(() => readThemeHint() ?? 'dark');
  const [storageError, setStorageError] = useState(false);
  const [screen, setScreen] = useState<Screen>(() => {
    const id = readerIdFromHistory();
    return id ? { name: 'reader', id } : { name: 'library' };
  });

  useEffect(() => {
    let active = true;
    Promise.all([library.list(), library.getTheme()])
      .then(([nextBooks, nextTheme]) => {
        if (!active) return;
        setBooks(nextBooks);
        setTheme(nextTheme);
        writeThemeHint(nextTheme);
      })
      .catch(() => {
        if (active) setStorageError(true);
      });
    return () => {
      active = false;
    };
  }, [library]);

  useEffect(() => {
    const onPop = () => {
      const id = readerIdFromHistory();
      setScreen(id ? { name: 'reader', id } : { name: 'library' });
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // The theme tints the whole document, so the page behind the app (and the
  // browser's scrollbars and overscroll) match before the next paint.
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta instanceof HTMLMetaElement) {
      const token = screen.name === 'reader' ? '--stage' : '--bg';
      const color = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
      if (color) meta.content = color;
    }
    if (screen.name === 'library') {
      document.title = 'Leitor de PDFs';
      return;
    }
    const book = books?.find((item) => item.id === screen.id);
    document.title = book ? `${book.title} · Leitor de PDFs` : 'Leitor de PDFs';
  }, [books, screen, theme]);

  const handleBook = useCallback((meta: BookMeta) => {
    setBooks((current) => current?.map((book) => (book.id === meta.id ? meta : book)) ?? current);
  }, []);

  const changeTheme = useCallback(
    (next: ThemeName) => {
      writeThemeHint(next);
      void library.setTheme(next);
      // Cross-fade the whole interface into the new tint where supported.
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (calm || typeof document.startViewTransition !== 'function') {
        setTheme(next);
        return;
      }
      document.startViewTransition(() => flushSync(() => setTheme(next)));
    },
    [library],
  );

  const openBook = useCallback((id: string) => {
    window.history.pushState({ leitorBook: id }, '');
    setScreen({ name: 'reader', id });
  }, []);

  const closeBook = useCallback(() => {
    if (readerIdFromHistory()) window.history.back();
    else setScreen({ name: 'library' });
  }, []);

  return (
    <main className="app" data-theme={theme}>
      {screen.name === 'library' ? (
        <Library
          library={library}
          books={books}
          storageError={storageError}
          theme={theme}
          onTheme={changeTheme}
          onBooks={setBooks}
          onOpen={openBook}
        />
      ) : (
        <Suspense
          fallback={
            <div className="reader" data-theme={theme}>
              <div className="reader-fallback">
                <div className="reader-wait">
                  <IconBookOpen className="icon loader-book" />
                  <p className="reader-message">Abrindo livro…</p>
                </div>
              </div>
            </div>
          }
        >
          <Reader
            key={screen.id}
            bookId={screen.id}
            initial={books?.find((book) => book.id === screen.id) ?? null}
            library={library}
            theme={theme}
            onTheme={changeTheme}
            onBook={handleBook}
            onBack={closeBook}
          />
        </Suspense>
      )}
    </main>
  );
}

function readerIdFromHistory(): string | null {
  const state = window.history.state as { leitorBook?: unknown } | null;
  return typeof state?.leitorBook === 'string' ? state.leitorBook : null;
}
