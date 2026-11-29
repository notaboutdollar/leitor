import { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { ReaderChrome } from './ReaderChrome.tsx';
import { IconBack, IconBookOpen } from './Icons.tsx';
import { loadPdf, releasePdf } from '../lib/pdf.ts';
import type { BookMeta, Library } from '../lib/libraryStore.ts';
import {
  clampOffset,
  clampPage,
  clampZoom,
  pageOverflows,
  stepZoom,
  type ThemeName,
} from '../lib/reading.ts';
import { usePageRenderer } from '../reader/usePageRenderer.ts';
import { usePageTurn } from '../reader/usePageTurn.ts';
import { useReaderGestures } from '../reader/useReaderGestures.ts';

type ReaderProps = {
  bookId: string;
  initial: BookMeta | null;
  library: Library;
  theme: ThemeName;
  onTheme: (theme: ThemeName) => void;
  onBook: (book: BookMeta) => void;
  onBack: () => void;
};

export default function Reader({
  bookId,
  initial,
  library,
  theme,
  onTheme,
  onBook,
  onBack,
}: ReaderProps) {
  const shellRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tapRef = useRef<HTMLDivElement>(null);
  const queue = useRef(Promise.resolve());
  const mounted = useRef(true);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [book, setBook] = useState<BookMeta | null>(initial);
  const [page, setPage] = useState(() =>
    initial ? clampPage(initial.lastPage, initial.pageCount) : 1,
  );
  const [zoom, setZoom] = useState(() => clampZoom(initial?.zoom ?? 1));
  const [bookmarks, setBookmarks] = useState<number[]>(() => initial?.bookmarks ?? []);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [chrome, setChrome] = useState(false);
  const [marksOpen, setMarksOpen] = useState(false);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [offsetPage, setOffsetPage] = useState(page);
  const [gestureScale, setGestureScale] = useState(1);
  const [view, setView] = useState({ width: 0, height: 0 });
  const [dpr, setDpr] = useState(readDpr);
  const [waitingPage, setWaitingPage] = useState<number | null>(null);

  const pageRef = useRef(page);
  const zoomRef = useRef(zoom);
  const offsetRef = useRef(offset);

  useEffect(() => {
    pageRef.current = page;
    zoomRef.current = zoom;
    offsetRef.current = offset;
  });

  if (offsetPage !== page) {
    setOffsetPage(page);
    setOffset({ x: 0, y: 0 });
    setGestureScale(1);
  }

  const enqueue = useCallback((task: () => Promise<void>) => {
    queue.current = queue.current
      .catch(() => undefined)
      .then(task)
      .then(
        () => undefined,
        () => undefined,
      );
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const bindShell = useCallback((node: HTMLDivElement | null) => {
    shellRef.current = node;
    if (!node) return;
    const measure = () => {
      const rect = node.getBoundingClientRect();
      setView((current) =>
        current.width === rect.width && current.height === rect.height
          ? current
          : { width: rect.width, height: rect.height },
      );
      setDpr((current) => {
        const next = readDpr();
        return current === next ? current : next;
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  useEffect(() => {
    const state = { active: true };
    let loaded: PDFDocumentProxy | null = null;

    const open = async () => {
      try {
        const [meta, bytes] = await Promise.all([library.get(bookId), library.getFile(bookId)]);
        if (!state.active) return;
        if (!meta || !bytes) {
          setError('Este livro não está mais na biblioteca.');
          return;
        }
        const pdf = await loadPdf(bytes);
        if (!state.active) {
          await releasePdf(pdf);
          return;
        }
        loaded = pdf;
        setDoc(pdf);
        setBook(meta);
        setPage(clampPage(meta.lastPage, meta.pageCount));
        setZoom(clampZoom(meta.zoom));
        setBookmarks(meta.bookmarks);
        setReady(true);
      } catch {
        if (state.active) setError('Não foi possível abrir este livro.');
      }
    };

    void open();
    return () => {
      state.active = false;
      if (loaded) void releasePdf(loaded);
    };
  }, [bookId, library]);

  useEffect(() => {
    if (!ready) return;
    const target = page;
    enqueue(async () => {
      if (pageRef.current !== target) return;
      const meta = await library.saveProgress(bookId, target);
      if (meta && pageRef.current === target) onBook(meta);
    });
  }, [ready, page, bookId, library, onBook, enqueue]);

  useEffect(() => {
    if (!ready) return;
    const target = zoom;
    enqueue(async () => {
      if (zoomRef.current !== target) return;
      const meta = await library.saveZoom(bookId, target);
      if (meta && zoomRef.current === target) onBook(meta);
    });
  }, [ready, zoom, bookId, library, onBook, enqueue]);

  const padding = view.width >= 900 ? 56 : 14;
  const { fit, status, retry } = usePageRenderer({
    pdf: ready ? doc : null,
    page,
    pageCount: book?.pageCount ?? 1,
    viewWidth: view.width,
    viewHeight: view.height,
    zoom,
    padding,
    dpr,
    canvasRef,
  });
  usePageTurn(sheetRef, page, status === 'ready');

  const overflows = fit
    ? pageOverflows(fit.cssWidth, fit.cssHeight, view.width, view.height)
    : false;

  useEffect(() => {
    if (status === 'ready') return;
    const timer = window.setTimeout(() => setWaitingPage(page), 180);
    return () => window.clearTimeout(timer);
  }, [status, page]);

  const turn = useCallback(
    (delta: number) => {
      setPage((current) => clampPage(current + delta, book?.pageCount ?? 1));
    },
    [book?.pageCount],
  );

  const toggleChrome = useCallback(() => {
    setChrome((open) => {
      if (open) setMarksOpen(false);
      return !open;
    });
  }, []);

  useReaderGestures(
    tapRef,
    {
      pageOverflows: overflows,
      getOffset: () => offsetRef.current,
      onTap: (zone) => {
        if (zone === 'prev') turn(-1);
        else if (zone === 'next') turn(1);
        else toggleChrome();
      },
      onSwipe: (direction) => turn(direction === 'next' ? 1 : -1),
      onPan: (next) => {
        if (!fit) return;
        setOffset(clampOffset(next, fit.cssWidth, fit.cssHeight, view.width, view.height));
      },
      onPinch: (ratio) => {
        const next = clampZoom(zoomRef.current * ratio);
        setGestureScale(zoomRef.current === 0 ? 1 : next / zoomRef.current);
      },
      onPinchEnd: (ratio) => {
        setZoom((current) => clampZoom(current * ratio));
        setGestureScale(1);
      },
    },
    ready && !error,
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      const typing =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement;
      if (event.key === 'Escape') {
        event.preventDefault();
        if (marksOpen) {
          setMarksOpen(false);
          return;
        }
        onBack();
        return;
      }
      if (typing || !ready) return;
      if (event.key === 'ArrowRight' || event.key === 'ArrowDown' || event.key === 'PageDown') {
        event.preventDefault();
        turn(1);
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp' || event.key === 'PageUp') {
        event.preventDefault();
        turn(-1);
      } else if (event.key === 'Home') {
        event.preventDefault();
        setPage(1);
      } else if (event.key === 'End') {
        event.preventDefault();
        setPage(book?.pageCount ?? 1);
      } else if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        setZoom((current) => stepZoom(current, 'in'));
      } else if (event.key === '-' || event.key === '_') {
        event.preventDefault();
        setZoom((current) => stepZoom(current, 'out'));
      } else if (event.key === ' ' && !(target instanceof HTMLButtonElement)) {
        event.preventDefault();
        turn(event.shiftKey ? -1 : 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [marksOpen, onBack, ready, turn, book?.pageCount]);

  function toggleBookmark() {
    const target = pageRef.current;
    enqueue(async () => {
      const meta = await library.toggleBookmark(bookId, target);
      if (!meta) return;
      onBook(meta);
      if (mounted.current) setBookmarks(meta.bookmarks);
    });
  }

  const title = book?.title ?? initial?.title ?? 'Leitor';
  const pageCount = book?.pageCount ?? initial?.pageCount ?? 1;
  const sheetHidden = status !== 'ready';

  return (
    <section
      ref={bindShell}
      className={chrome ? 'reader is-chrome' : 'reader'}
      data-theme={theme}
      data-page={page}
      data-pages={pageCount}
      data-chrome={chrome ? 'open' : 'closed'}
    >
      <p className="sr-only" aria-live="polite">
        Página {page} de {pageCount}
      </p>
      {error && (
        <div className="reader-fallback">
          <button type="button" className="solo-back" onClick={onBack}>
            <IconBack />
            <span>Biblioteca</span>
          </button>
          <p className="reader-message">{error}</p>
        </div>
      )}
      {!error && !ready && (
        <div className="reader-fallback">
          <button type="button" className="solo-back" onClick={onBack} aria-label="Voltar à biblioteca">
            <IconBack />
            <span>Biblioteca</span>
          </button>
          <div className="reader-wait">
            <IconBookOpen className="icon loader-book" />
            <p className="reader-message">Abrindo livro…</p>
          </div>
        </div>
      )}
      {!error && ready && (
        <>
          <div className="stage">
            <div
              ref={sheetRef}
              className="sheet"
              data-hidden={sheetHidden ? 'true' : 'false'}
              style={
                fit
                  ? {
                      width: fit.cssWidth,
                      height: fit.cssHeight,
                      transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${gestureScale})`,
                    }
                  : undefined
              }
            >
              <canvas ref={canvasRef} className="page-canvas" aria-hidden="true" />
            </div>
            {waitingPage === page && status !== 'ready' && status !== 'error' && (
              <p className="page-wait">Carregando página…</p>
            )}
          </div>
          <div ref={tapRef} className="tap" aria-hidden="true" />
          {status === 'error' && (
            <div className="page-error">
              <p>Não foi possível mostrar esta página.</p>
              <button type="button" className="btn btn-accent" onClick={retry}>
                Tentar de novo
              </button>
            </div>
          )}
          <ReaderChrome
            visible={chrome}
            title={title}
            page={page}
            pageCount={pageCount}
            zoom={zoom}
            theme={theme}
            bookmarked={bookmarks.includes(page)}
            bookmarks={bookmarks}
            marksOpen={marksOpen}
            onBack={onBack}
            onTheme={onTheme}
            onZoom={(direction) => setZoom((current) => stepZoom(current, direction))}
            onPage={(next) => setPage(clampPage(next, pageCount))}
            onToggleBookmark={toggleBookmark}
            onToggleMarks={() => setMarksOpen((open) => !open)}
            onJump={(next) => {
              setPage(clampPage(next, pageCount));
              setMarksOpen(false);
            }}
          />
        </>
      )}
    </section>
  );
}

function readDpr(): number {
  const ratio = window.devicePixelRatio || 1;
  if (!Number.isFinite(ratio) || ratio < 1) return 1;
  return Math.min(3, ratio);
}
