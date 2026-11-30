import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { fitPage, type FittedPage } from '../lib/reading.ts';
import { renderPageBitmap } from '../lib/pdf.ts';

type PageSize = { width: number; height: number };

type Options = {
  pdf: PDFDocumentProxy | null;
  page: number;
  pageCount: number;
  viewWidth: number;
  viewHeight: number;
  zoom: number;
  layoutZoom?: number;
  padding: number;
  dpr: number;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  spareCanvasRef?: RefObject<HTMLCanvasElement | null>;
  underCanvasRef?: RefObject<HTMLCanvasElement | null>;
  underPage?: number | null;
};

export function usePageRenderer({
  pdf,
  page,
  pageCount,
  viewWidth,
  viewHeight,
  zoom,
  layoutZoom = zoom,
  padding,
  dpr,
  canvasRef,
  spareCanvasRef,
  underCanvasRef,
  underPage = null,
}: Options): {
  fit: FittedPage | null;
  layoutFit: FittedPage | null;
  pageSize: PageSize | null;
  status: 'loading' | 'ready' | 'error';
  retry: () => void;
} {
  const cacheRef = useRef(new Map<string, HTMLCanvasElement>());
  const sizesRef = useRef(new Map<number, PageSize>());
  const shownRef = useRef<HTMLCanvasElement | null>(null);
  const [sizes, setSizes] = useState<Record<number, PageSize>>({});
  const [cachedKeys, setCachedKeys] = useState<ReadonlySet<string>>(() => new Set());
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [nonce, setNonce] = useState(0);
  const [trackedPage, setTrackedPage] = useState(page);
  const [boundPdf, setBoundPdf] = useState(pdf);

  const fit = useMemo(() => {
    const known = sizes[page];
    if (!known || viewWidth < 2 || viewHeight < 2) return null;
    return fitPage({
      pageWidth: known.width,
      pageHeight: known.height,
      viewWidth,
      viewHeight,
      zoom,
      padding,
    });
  }, [sizes, page, viewWidth, viewHeight, zoom, padding]);

  const layoutFit = useMemo(() => {
    const known = sizes[page];
    if (!known || viewWidth < 2 || viewHeight < 2) return null;
    return fitPage({
      pageWidth: known.width,
      pageHeight: known.height,
      viewWidth,
      viewHeight,
      zoom: layoutZoom,
      padding,
    });
  }, [sizes, page, viewWidth, viewHeight, layoutZoom, padding]);

  const bitmapKey = fit ? cacheKey(page, fit.cssWidth, fit.cssHeight, dpr) : null;
  const hasCache = bitmapKey ? cachedKeys.has(bitmapKey) : false;

  if (boundPdf !== pdf) {
    setBoundPdf(pdf);
    setSizes({});
    setCachedKeys(new Set());
    setStatus('loading');
    shownRef.current = null;
  }

  if (trackedPage !== page) {
    setTrackedPage(page);
    if (!hasCache) setStatus('loading');
  }

  const paintVisible = (src: HTMLCanvasElement, pageNumber: number) => {
    const visible = shownRef.current ?? canvasRef.current;
    const spare = spareCanvasRef?.current && spareCanvasRef.current !== visible ? spareCanvasRef.current : null;
    const needsResize = !visible || visible.width !== src.width || visible.height !== src.height;
    if (needsResize && spare) {
      paintCanvas(spare, src);
      spare.dataset.painted = String(pageNumber);
      spare.classList.add('is-shown');
      if (visible && visible !== spare) visible.classList.remove('is-shown');
      shownRef.current = spare;
      return;
    }
    if (visible) {
      paintCanvas(visible, src);
      visible.dataset.painted = String(pageNumber);
      visible.classList.add('is-shown');
      shownRef.current = visible;
    }
  };

  useLayoutEffect(() => {
    cacheRef.current.clear();
    sizesRef.current.clear();
    shownRef.current = canvasRef.current;
    canvasRef.current?.classList.add('is-shown');
    spareCanvasRef?.current?.classList.remove('is-shown');
  }, [pdf, canvasRef, spareCanvasRef]);

  useLayoutEffect(() => {
    if (!bitmapKey) return;
    const hit = cacheRef.current.get(bitmapKey);
    if (!hit) return;
    paintVisible(hit, page);
    setStatus('ready');
  }, [bitmapKey, page]);

  useEffect(() => {
    if (!pdf || viewWidth < 2 || viewHeight < 2) return;
    const abort = new AbortController();
    const doc = pdf;

    const publishCache = () => {
      setCachedKeys((current) => {
        const next = new Set(cacheRef.current.keys());
        if (next.size === current.size && [...next].every((key) => current.has(key))) return current;
        return next;
      });
    };

    const publish = (pageNumber: number, size: PageSize) => {
      setSizes((current) => {
        const existing = current[pageNumber];
        if (existing && existing.width === size.width && existing.height === size.height) return current;
        return { ...current, [pageNumber]: size };
      });
    };

    const run = async () => {
      try {
        const currentSize = await ensureSize(doc, page, sizesRef.current, abort.signal);
        if (!currentSize || abort.signal.aborted) return;
        publish(page, currentSize);
        const currentFit = fitPage({
          pageWidth: currentSize.width,
          pageHeight: currentSize.height,
          viewWidth,
          viewHeight,
          zoom,
          padding,
        });
        const currentKey = cacheKey(page, currentFit.cssWidth, currentFit.cssHeight, dpr);
        const protect = new Set<string>([currentKey]);
        const cached = cacheRef.current.get(currentKey);
        if (cached) {
          paintVisible(cached, page);
          setStatus('ready');
        } else {
          const bitmap = await renderPageBitmap(
            doc,
            page,
            currentFit.cssWidth,
            currentFit.cssHeight,
            dpr,
            abort.signal,
          );
          if (abort.signal.aborted) return;
          if (!bitmap) {
            setStatus('error');
            return;
          }
          remember(cacheRef.current, currentKey, bitmap, protect);
          publishCache();
          paintVisible(bitmap, page);
          setStatus('ready');
        }

        for (const neighbor of [page + 1, page - 1]) {
          if (neighbor < 1 || neighbor > pageCount || abort.signal.aborted) continue;
          const neighborSize = await ensureSize(doc, neighbor, sizesRef.current, abort.signal);
          if (!neighborSize || abort.signal.aborted) return;
          publish(neighbor, neighborSize);
          const neighborFit = fitPage({
            pageWidth: neighborSize.width,
            pageHeight: neighborSize.height,
            viewWidth,
            viewHeight,
            zoom,
            padding,
          });
          const neighborKey = cacheKey(neighbor, neighborFit.cssWidth, neighborFit.cssHeight, dpr);
          protect.add(neighborKey);
          if (cacheRef.current.has(neighborKey)) continue;
          const bitmap = await renderPageBitmap(
            doc,
            neighbor,
            neighborFit.cssWidth,
            neighborFit.cssHeight,
            dpr,
            abort.signal,
          );
          if (!bitmap || abort.signal.aborted) continue;
          remember(cacheRef.current, neighborKey, bitmap, protect);
          publishCache();
        }
      } catch {
        if (!abort.signal.aborted) setStatus('error');
      }
    };

    void run();
    return () => abort.abort();
  }, [pdf, page, pageCount, viewWidth, viewHeight, zoom, padding, dpr, nonce]);

  useEffect(() => {
    const dest = underCanvasRef?.current;
    if (!dest || !underPage || underPage < 1 || underPage > pageCount) return;
    const known = sizes[underPage] ?? sizesRef.current.get(underPage);
    const width = layoutFit?.cssWidth ?? fit?.cssWidth;
    const height = layoutFit?.cssHeight ?? fit?.cssHeight;
    if (!known || !width || !height) return;
    const neighborFit = fitPage({
      pageWidth: known.width,
      pageHeight: known.height,
      viewWidth,
      viewHeight,
      zoom: layoutZoom,
      padding,
    });
    const key = cacheKey(underPage, neighborFit.cssWidth, neighborFit.cssHeight, dpr);
    const hit = cacheRef.current.get(key);
    if (hit) {
      paintCanvas(dest, hit);
      dest.dataset.painted = String(underPage);
      return;
    }
    if (!pdf) return;
    const abort = new AbortController();
    const target = underPage;
    void (async () => {
      const bitmap = await renderPageBitmap(pdf, target, neighborFit.cssWidth, neighborFit.cssHeight, dpr, abort.signal);
      if (!bitmap || abort.signal.aborted || underCanvasRef.current !== dest) return;
      remember(cacheRef.current, key, bitmap, new Set([key]));
      paintCanvas(dest, bitmap);
      dest.dataset.painted = String(target);
    })();
    return () => abort.abort();
  }, [pdf, underPage, underCanvasRef, pageCount, sizes, layoutFit, fit, viewWidth, viewHeight, layoutZoom, padding, dpr]);

  const retry = () => {
    setStatus('loading');
    setNonce((current) => current + 1);
  };

  return { fit, layoutFit, pageSize: sizes[page] ?? null, status, retry };
}

export function paintCanvas(dest: HTMLCanvasElement, src: HTMLCanvasElement) {
  if (dest.width !== src.width || dest.height !== src.height) {
    dest.width = src.width;
    dest.height = src.height;
  }
  const context = dest.getContext('2d');
  if (!context) return;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.drawImage(src, 0, 0);
}

async function ensureSize(
  pdf: PDFDocumentProxy,
  pageNumber: number,
  sizes: Map<number, PageSize>,
  signal: AbortSignal,
): Promise<PageSize | null> {
  const cached = sizes.get(pageNumber);
  if (cached) return cached;
  const pdfPage = await pdf.getPage(pageNumber);
  if (signal.aborted) {
    pdfPage.cleanup();
    return null;
  }
  const viewport = pdfPage.getViewport({ scale: 1 });
  const size = { width: viewport.width, height: viewport.height };
  sizes.set(pageNumber, size);
  pdfPage.cleanup();
  return size;
}

function cacheKey(page: number, cssWidth: number, cssHeight: number, dpr: number): string {
  return `${page}:${cssWidth}x${cssHeight}@${Math.round(dpr * 100)}`;
}

function remember(
  cache: Map<string, HTMLCanvasElement>,
  key: string,
  canvas: HTMLCanvasElement,
  protect: ReadonlySet<string>,
) {
  cache.delete(key);
  cache.set(key, canvas);
  for (const existing of [...cache.keys()]) {
    if (cache.size <= 4) break;
    if (protect.has(existing)) continue;
    cache.delete(existing);
  }
}
