import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { ReaderChrome } from './ReaderChrome.tsx';
import { TextFlow } from './TextFlow.tsx';
import { IconBack, IconBookOpen } from './Icons.tsx';
import { getPageTextItems, loadPdf, releasePdf } from '../lib/pdf.ts';
import type { BookMeta, Library } from '../lib/libraryStore.ts';
import {
  defaultFontSize,
  nextLineSpacing,
  readReaderPrefs,
  stepFontSize,
  writeReaderPrefs,
  type LineSpacing,
  type ViewMode,
} from '../lib/readerPrefs.ts';
import {
  bookmarkSnippet,
  clampOffset,
  clampPage,
  clampZoom,
  fitPage,
  isPageBookmarked,
  pageOverflows,
  sanitizeBookmarks,
  stepZoom,
  type Bookmark,
  type ThemeName,
} from '../lib/reading.ts';
import { zoomAround } from '../lib/zoomFocus.ts';
import { usePageRenderer } from '../reader/usePageRenderer.ts';
import { usePageTurn } from '../reader/usePageTurn.ts';
import { probeBookText, usePageText } from '../reader/usePageText.ts';
import { useChromeInsets } from '../reader/useChromeInsets.ts';
import { useStageWheel } from '../reader/useStageWheel.ts';
import { reflowPage } from '../lib/reflow.ts';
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
  const prefs = readReaderPrefs();
  const shellRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const spareCanvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const textPaneRef = useRef<HTMLDivElement>(null);
  const queue = useRef(Promise.resolve());
  const mounted = useRef(true);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [book, setBook] = useState<BookMeta | null>(initial);
  const [page, setPage] = useState(() =>
    initial ? clampPage(initial.lastPage, initial.pageCount) : 1,
  );
  const [zoom, setZoom] = useState(() => clampZoom(initial?.zoom ?? 1));
  const [targetZoom, setTargetZoom] = useState(() => clampZoom(initial?.zoom ?? 1));
  const [bookmarks, setBookmarks] = useState<Bookmark[]>(() =>
    sanitizeBookmarks(initial?.bookmarks ?? [], initial?.pageCount ?? 1),
  );
  const [toast, setToast] = useState<string | null>(null);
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
  const [mode, setMode] = useState<ViewMode>(() => prefs.viewMode ?? 'text');
  const [modeReady, setModeReady] = useState(() => prefs.viewMode === 'page');
  const fontCustomized = useRef(prefs.fontSizeSet);
  const [fontSize, setFontSize] = useState(prefs.fontSize);
  const [spacing, setSpacing] = useState<LineSpacing>(prefs.spacing);
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenSupported, setFullscreenSupported] = useState(false);

  const pageRef = useRef(page);
  const zoomRef = useRef(zoom);
  const offsetRef = useRef(offset);
  const modeRef = useRef(mode);
  const gestureScaleRef = useRef(gestureScale);
  const viewRef = useRef(view);
  const pinchFocusRef = useRef({ x: 0, y: 0 });
  const pinchOriginRef = useRef<{
    width: number;
    height: number;
    scale: number;
    offset: { x: number; y: number };
  } | null>(null);

  useEffect(() => {
    pageRef.current = page;
    zoomRef.current = zoom;
    offsetRef.current = offset;
    modeRef.current = mode;
    gestureScaleRef.current = gestureScale;
    viewRef.current = view;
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
    setFullscreenSupported(canFullscreen());
    const sync = () => setFullscreen(isFullscreenActive());
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync);
    return () => {
      mounted.current = false;
      document.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('webkitfullscreenchange', sync);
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
    const abort = new AbortController();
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
        const nextZoom = clampZoom(meta.zoom);
        setZoom(nextZoom);
        setTargetZoom(nextZoom);
        setBookmarks(sanitizeBookmarks(meta.bookmarks, meta.pageCount));
        if (meta.opened) {
          setToast(`Você parou na página ${clampPage(meta.lastPage, meta.pageCount)}`);
        }
        const storedMode = readReaderPrefs().viewMode;
        if (storedMode === 'page') {
          setMode('page');
          setModeReady(true);
        } else {
          const hasText = await probeBookText(
            pdf,
            [clampPage(meta.lastPage, meta.pageCount), 1, 2, Math.round(meta.pageCount / 2)],
            abort.signal,
          );
          if (!state.active) return;
          setMode(hasText || storedMode === 'text' ? 'text' : 'page');
          setModeReady(true);
        }
        setReady(true);
      } catch {
        if (state.active) setError('Não foi possível abrir este livro.');
      }
    };

    void open();
    return () => {
      state.active = false;
      abort.abort();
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

  const pageCount = book?.pageCount ?? initial?.pageCount ?? 1;
  const chromeInsets = useChromeInsets(shellRef, chrome, `${marksOpen}:${mode}:${fontSize}`);
  const chromeTop = chrome ? chromeInsets.top : 0;
  const chromeBottom = chrome ? chromeInsets.bottom : 0;
  const pageViewHeight = Math.max(1, view.height - chromeTop - chromeBottom);
  const padding = view.width >= 900 ? (pageViewHeight < 680 ? 20 : 36) : 14;

  useEffect(() => {
    if (fontCustomized.current || view.width < 2) return;
    const next = defaultFontSize(view.width);
    setFontSize((current) => (current === next ? current : next));
  }, [view.width]);

  const { layoutFit, pageSize, status, retry } = usePageRenderer({
    pdf: ready && mode === 'page' ? doc : null,
    page,
    pageCount,
    viewWidth: view.width,
    viewHeight: pageViewHeight,
    zoom: targetZoom,
    layoutZoom: zoom,
    padding,
    dpr,
    canvasRef,
    spareCanvasRef,
  });

  const focusCenter = useCallback(() => {
    pinchFocusRef.current = { x: viewRef.current.width / 2, y: Math.max(1, pageViewHeight) / 2 };
  }, [pageViewHeight]);

  useLayoutEffect(() => {
    if (status !== 'ready' && status !== 'error') return;
    if (targetZoom === zoom) return;
    if (!layoutFit || !pageSize) {
      setZoom(targetZoom);
      setGestureScale(1);
      return;
    }
    const nextLayout = fitPage({
      pageWidth: pageSize.width,
      pageHeight: pageSize.height,
      viewWidth: view.width,
      viewHeight: pageViewHeight,
      zoom: targetZoom,
      padding,
    });
    const focus = pinchFocusRef.current.x || pinchFocusRef.current.y
      ? pinchFocusRef.current
      : { x: view.width / 2, y: pageViewHeight / 2 };
    setOffset(
      zoomAround({
        oldWidth: layoutFit.cssWidth,
        oldHeight: layoutFit.cssHeight,
        oldScale: gestureScaleRef.current,
        oldOffset: offsetRef.current,
        newWidth: nextLayout.cssWidth,
        newHeight: nextLayout.cssHeight,
        newScale: 1,
        viewWidth: view.width,
        viewHeight: pageViewHeight,
        focus,
      }),
    );
    setZoom(targetZoom);
    setGestureScale(1);
  }, [status, targetZoom, zoom, layoutFit, pageSize, view.width, view.height, pageViewHeight, padding]);

  const overflows = layoutFit
    ? pageOverflows(
        layoutFit.cssWidth * gestureScale,
        layoutFit.cssHeight * gestureScale,
        view.width,
        pageViewHeight,
      )
    : false;
  const zoomed = zoom > 1 || targetZoom > 1 || gestureScale > 1;
  const canPan = overflows || zoomed;

  const text = usePageText(ready ? doc : null, page, mode === 'text');
  usePageTurn(sheetRef, page, mode === 'page' && status === 'ready');
  usePageTurn(textPaneRef, page, mode === 'text' && text.status === 'ready');

  useEffect(() => {
    if (mode !== 'text') return;
    textPaneRef.current?.scrollTo({ top: 0, left: 0 });
  }, [page, mode]);

  useEffect(() => {
    if (status === 'ready') return;
    const timer = window.setTimeout(() => setWaitingPage(page), 180);
    return () => window.clearTimeout(timer);
  }, [status, page]);

  const turn = useCallback(
    (delta: number) => {
      setPage((current) => clampPage(current + delta, pageCount));
    },
    [pageCount],
  );

  const toggleChrome = useCallback(() => {
    setChrome((open) => {
      if (open) setMarksOpen(false);
      return !open;
    });
  }, []);

  const changeMode = useCallback((next: ViewMode) => {
    setMode(next);
    writeReaderPrefs({ viewMode: next });
    setGestureScale(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  const toggleFullscreen = useCallback(() => {
    void requestToggleFullscreen();
  }, []);

  const applyPinch = (
    layout: { cssWidth: number; cssHeight: number },
    ratio: number,
    focus: { x: number; y: number },
    viewport: { width: number; height: number },
    ended: boolean,
  ) => {
    pinchFocusRef.current = focus;
    const origin = pinchOriginRef.current ?? {
      width: layout.cssWidth,
      height: layout.cssHeight,
      scale: 1,
      offset: { x: 0, y: 0 },
    };
    const next = clampZoom(zoomRef.current * ratio);
    const nextScale = zoomRef.current === 0 ? 1 : next / zoomRef.current;
    const nextOffset = zoomAround({
      oldWidth: origin.width,
      oldHeight: origin.height,
      oldScale: origin.scale,
      oldOffset: origin.offset,
      newWidth: layout.cssWidth,
      newHeight: layout.cssHeight,
      newScale: nextScale,
      viewWidth: viewport.width,
      viewHeight: viewport.height,
      focus,
    });
    offsetRef.current = nextOffset;
    gestureScaleRef.current = nextScale;
    setOffset(nextOffset);
    if (ended && next === zoomRef.current) {
      gestureScaleRef.current = 1;
      pinchOriginRef.current = null;
      setGestureScale(1);
      return;
    }
    setGestureScale(nextScale);
    if (ended) {
      pinchOriginRef.current = null;
      setTargetZoom(next);
    }
  };

  const stageView = { width: view.width, height: pageViewHeight };

  useReaderGestures(
    mode === 'text' ? textPaneRef : stageRef,
    {
      pageOverflows: mode === 'page' && canPan,
      allowVerticalScroll: mode === 'text',
      getOffset: () => offsetRef.current,
      onTap: (zone) => {
        if (zone === 'prev') turn(-1);
        else if (zone === 'next') turn(1);
        else toggleChrome();
      },
      onSwipe: (direction) => turn(direction === 'next' ? 1 : -1),
      onPan: (next) => {
        if (!layoutFit || mode !== 'page') return;
        setOffset(
          clampOffset(
            next,
            layoutFit.cssWidth * gestureScaleRef.current,
            layoutFit.cssHeight * gestureScaleRef.current,
            view.width,
            pageViewHeight,
          ),
        );
      },
      onPinchStart: (focus) => {
        if (mode !== 'page' || !layoutFit) return;
        pinchFocusRef.current = focus;
        pinchOriginRef.current = {
          width: layoutFit.cssWidth,
          height: layoutFit.cssHeight,
          scale: gestureScaleRef.current,
          offset: { ...offsetRef.current },
        };
      },
      onPinch: (ratio, focus) => {
        if (mode !== 'page' || !layoutFit) return;
        applyPinch(layoutFit, ratio, focus, stageView, false);
      },
      onPinchEnd: (ratio, focus) => {
        if (mode !== 'page' || !layoutFit) return;
        applyPinch(layoutFit, ratio, focus, stageView, true);
      },
      onDoubleTap: () => {
        if (mode !== 'page') return;
        if (zoomRef.current <= 1 && targetZoom <= 1) return;
        focusCenter();
        setTargetZoom(1);
        setOffset({ x: 0, y: 0 });
        setChrome(false);
        setMarksOpen(false);
      },
    },
    ready && !error,
  );

  useStageWheel(
    stageRef,
    {
      canPan: mode === 'page' && canPan,
      onPan: (delta) => {
        if (!layoutFit || mode !== 'page') return;
        const current = offsetRef.current;
        setOffset(
          clampOffset(
            { x: current.x + delta.x, y: current.y + delta.y },
            layoutFit.cssWidth * gestureScaleRef.current,
            layoutFit.cssHeight * gestureScaleRef.current,
            view.width,
            pageViewHeight,
          ),
        );
      },
      onZoom: (factor, focus) => {
        if (mode !== 'page' || !layoutFit) return;
        pinchFocusRef.current = focus;
        setTargetZoom((current) => clampZoom(current * factor));
      },
    },
    ready && !error && mode === 'page',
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
        if (isFullscreenActive()) {
          void exitFullscreen();
          return;
        }
        if (marksOpen) {
          setMarksOpen(false);
          return;
        }
        onBack();
        return;
      }
      if (typing || !ready) return;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        if (modeRef.current === 'page' && zoomRef.current > 1) {
          event.preventDefault();
          const layout = layoutFit;
          if (!layout) return;
          const step = Math.max(48, pageViewHeight * 0.12);
          const current = offsetRef.current;
          const deltaY = event.key === 'ArrowUp' ? step : -step;
          setOffset(
            clampOffset(
              { x: current.x, y: current.y + deltaY },
              layout.cssWidth * gestureScaleRef.current,
              layout.cssHeight * gestureScaleRef.current,
              view.width,
              pageViewHeight,
            ),
          );
          return;
        }
        event.preventDefault();
        turn(event.key === 'ArrowDown' ? 1 : -1);
      } else if (event.key === 'ArrowRight' || event.key === 'PageDown') {
        event.preventDefault();
        turn(1);
      } else if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
        event.preventDefault();
        turn(-1);
      } else if (event.key === 'Home') {
        event.preventDefault();
        setPage(1);
      } else if (event.key === 'End') {
        event.preventDefault();
        setPage(pageCount);
      } else if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        if (modeRef.current === 'text') {
          fontCustomized.current = true;
          setFontSize((current) => {
            const next = stepFontSize(current, 'in');
            writeReaderPrefs({ fontSize: next });
            return next;
          });
        } else {
          focusCenter();
          setTargetZoom((current) => stepZoom(current, 'in'));
        }
      } else if (event.key === '-' || event.key === '_') {
        event.preventDefault();
        if (modeRef.current === 'text') {
          fontCustomized.current = true;
          setFontSize((current) => {
            const next = stepFontSize(current, 'out');
            writeReaderPrefs({ fontSize: next });
            return next;
          });
        } else {
          focusCenter();
          setTargetZoom((current) => stepZoom(current, 'out'));
        }
      } else if (event.key === ' ' && !(target instanceof HTMLButtonElement)) {
        event.preventDefault();
        turn(event.shiftKey ? -1 : 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [marksOpen, onBack, ready, turn, pageCount, focusCenter, layoutFit, pageViewHeight, view.width]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  async function snippetFor(target: number): Promise<string> {
    if (modeRef.current === 'text' && text.status === 'ready' && pageRef.current === target) {
      return bookmarkSnippet(text.blocks.map((block) => block.text).join(' '));
    }
    if (!doc) return '';
    try {
      const items = await getPageTextItems(doc, target, new AbortController().signal);
      return bookmarkSnippet(reflowPage(items).map((block) => block.text).join(' '));
    } catch {
      return '';
    }
  }

  function toggleBookmarkAt(target = pageRef.current) {
    enqueue(async () => {
      const snippet = isPageBookmarked(bookmarks, target) ? '' : await snippetFor(target);
      const meta = await library.toggleBookmark(bookId, target, snippet);
      if (!meta) return;
      onBook(meta);
      if (mounted.current) setBookmarks(meta.bookmarks);
    });
  }

  const title = book?.title ?? initial?.title ?? 'Leitor de PDFs';
  const sheetHidden = status !== 'ready';
  const open = !error && ready && modeReady;

  return (
    <section
      ref={bindShell}
      className={chrome ? 'reader is-chrome' : 'reader'}
      data-theme={theme}
      data-page={page}
      data-pages={pageCount}
      data-chrome={chrome ? 'open' : 'closed'}
      data-mode={open ? mode : undefined}
      data-font-size={fontSize}
      data-spacing={spacing}
      data-fullscreen={fullscreen ? 'on' : 'off'}
      data-zoom={zoom}
      data-offset-x={Math.round(offset.x)}
      data-offset-y={Math.round(offset.y)}
      data-chrome-top={Math.round(chromeTop)}
      data-chrome-bottom={Math.round(chromeBottom)}
      style={
        {
          '--text-size': `${fontSize}px`,
          '--chrome-top': `${chromeTop}px`,
          '--chrome-bottom': `${chromeBottom}px`,
        } as CSSProperties
      }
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
      {!error && (!ready || !modeReady) && (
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
      {open && mode === 'page' && (
        <>
          <div
            ref={stageRef}
            className={canPan ? 'stage is-pannable' : 'stage'}
            data-pannable={canPan ? 'true' : 'false'}
          >
            <div
              ref={sheetRef}
              className="sheet"
              data-hidden={sheetHidden ? 'true' : 'false'}
              style={
                layoutFit
                  ? {
                      width: layoutFit.cssWidth,
                      height: layoutFit.cssHeight,
                      transform: `translate3d(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px), 0) scale(${gestureScale})`,
                    }
                  : undefined
              }
            >
              <canvas ref={canvasRef} className="page-canvas is-shown" aria-hidden="true" />
              <canvas ref={spareCanvasRef} className="page-canvas" aria-hidden="true" />
            </div>
            {waitingPage === page && status !== 'ready' && status !== 'error' && (
              <p className="page-wait">Carregando página…</p>
            )}
          </div>
          {status === 'error' && (
            <div className="page-error">
              <p>Não foi possível mostrar esta página.</p>
              <button type="button" className="btn btn-accent" onClick={retry}>
                Tentar de novo
              </button>
            </div>
          )}
        </>
      )}
      {open && mode === 'text' && (
        <div ref={textPaneRef} className="text-pane" data-spacing={spacing}>
          <TextFlow
            page={page}
            status={text.status}
            hasText={text.hasText}
            blocks={text.blocks}
            onRetry={text.retry}
            onPageFallback={() => changeMode('page')}
          />
        </div>
      )}
      {open && (
        <ReaderChrome
          visible={chrome}
          title={title}
          page={page}
          pageCount={pageCount}
          zoom={zoom}
          theme={theme}
          bookmarked={isPageBookmarked(bookmarks, page)}
          bookmarks={bookmarks}
          marksOpen={marksOpen}
          mode={mode}
          fontSize={fontSize}
          spacing={spacing}
          fullscreenSupported={fullscreenSupported}
          fullscreen={fullscreen}
          onBack={onBack}
          onTheme={onTheme}
          onZoom={(direction) => {
            focusCenter();
            setTargetZoom((current) => stepZoom(current, direction));
          }}
          onPage={(next) => setPage(clampPage(next, pageCount))}
          onToggleBookmark={() => toggleBookmarkAt(page)}
          onToggleMarks={() => setMarksOpen((openMarks) => !openMarks)}
          onRemoveBookmark={(target) => toggleBookmarkAt(target)}
          onJump={(next) => {
            setPage(clampPage(next, pageCount));
            setMarksOpen(false);
          }}
          onMode={changeMode}
          onFontSize={(direction) => {
            fontCustomized.current = true;
            setFontSize((current) => {
              const next = stepFontSize(current, direction);
              writeReaderPrefs({ fontSize: next });
              return next;
            });
          }}
          onSpacing={() => {
            setSpacing((current) => {
              const next = nextLineSpacing(current);
              writeReaderPrefs({ spacing: next });
              return next;
            });
          }}
          onFullscreen={toggleFullscreen}
        />
      )}
      {toast && (
        <p className="toast" role="status">
          {toast}
        </p>
      )}
    </section>
  );
}

function readDpr(): number {
  const ratio = window.devicePixelRatio || 1;
  if (!Number.isFinite(ratio) || ratio < 1) return 1;
  return Math.min(3, ratio);
}

function canFullscreen(): boolean {
  const doc = document as Document & { webkitFullscreenEnabled?: boolean };
  return Boolean(doc.fullscreenEnabled || doc.webkitFullscreenEnabled);
}

function isFullscreenActive(): boolean {
  const doc = document as Document & { webkitFullscreenElement?: Element | null };
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

async function requestToggleFullscreen(): Promise<void> {
  const element = document.documentElement as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };
  const doc = document as Document & { webkitExitFullscreen?: () => Promise<void> | void };
  try {
    if (isFullscreenActive()) {
      if (doc.exitFullscreen) await doc.exitFullscreen();
      else await doc.webkitExitFullscreen?.();
      return;
    }
    if (element.requestFullscreen) await element.requestFullscreen();
    else await element.webkitRequestFullscreen?.();
  } catch {
    // The user or the browser can refuse the request.
  }
}

async function exitFullscreen(): Promise<void> {
  const doc = document as Document & { webkitExitFullscreen?: () => Promise<void> | void };
  try {
    if (!isFullscreenActive()) return;
    if (doc.exitFullscreen) await doc.exitFullscreen();
    else await doc.webkitExitFullscreen?.();
  } catch {
    // Already left fullscreen.
  }
}
