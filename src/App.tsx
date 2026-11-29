import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Library } from './components/Library.tsx';
import { idbKv } from './lib/idbKv.ts';
import { createLibrary, type BookMeta, type Library as LibraryApi } from './lib/libraryStore.ts';
import type { ThemeName } from './lib/reading.ts';

const Reader = lazy(() => import('./components/Reader.tsx'));

type Screen = { name: 'library' } | { name: 'reader'; id: string };

const themeColor: Record<ThemeName, string> = {
  light: '#e5dfd3',
  sepia: '#e7d3ae',
  dark: '#0c0b0a',
};

export default function App() {
  const [library] = useState<LibraryApi>(() => createLibrary(idbKv));
  const [books, setBooks] = useState<BookMeta[] | null>(null);
  const [theme, setTheme] = useState<ThemeName>('dark');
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

  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (!(meta instanceof HTMLMetaElement)) return;
    meta.content = screen.name === 'reader' ? themeColor[theme] : '#100e0c';
    if (screen.name === 'library') {
      document.title = 'Leitor';
      return;
    }
    const book = books?.find((item) => item.id === screen.id);
    document.title = book ? `${book.title} · Leitor` : 'Leitor';
  }, [books, screen, theme]);

  const handleBook = useCallback((meta: BookMeta) => {
    setBooks((current) => current?.map((book) => (book.id === meta.id ? meta : book)) ?? current);
  }, []);

  const changeTheme = useCallback(
    (next: ThemeName) => {
      setTheme(next);
      void library.setTheme(next);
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
    <main className="app">
      {screen.name === 'library' ? (
        <Library
          library={library}
          books={books}
          storageError={storageError}
          onBooks={setBooks}
          onOpen={openBook}
        />
      ) : (
        <Suspense
          fallback={
            <div className="reader" data-theme={theme}>
              <p className="reader-message">Abrindo livro…</p>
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
