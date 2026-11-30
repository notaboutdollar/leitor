import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist';
import { renderPixelRatio } from './reading.ts';
import { itemsFromTextContent, type PdfTextItem } from './reflow.ts';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;

export async function releasePdf(pdf: PDFDocumentProxy): Promise<void> {
  try {
    await pdf.cleanup();
  } catch {
    // The document can already be closing.
  }
  try {
    await pdf.loadingTask.destroy();
  } catch {
    // The worker can already be gone.
  }
}

export async function loadPdf(data: Uint8Array): Promise<PDFDocumentProxy> {
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  return getDocument({
    data: copy,
    disableAutoFetch: true,
    disableRange: true,
    disableStream: true,
    standardFontDataUrl: `${import.meta.env.BASE_URL}standard_fonts/`,
    verbosity: 0,
  }).promise;
}

export async function readTitle(pdf: PDFDocumentProxy): Promise<string | undefined> {
  try {
    const { info } = await pdf.getMetadata();
    const title = (info as { Title?: unknown }).Title;
    return typeof title === 'string' ? title : undefined;
  } catch {
    return undefined;
  }
}

export async function renderCover(pdf: PDFDocumentProxy): Promise<string> {
  const first = await pdf.getPage(1);
  const base = first.getViewport({ scale: 1 });
  first.cleanup();
  const cssWidth = 360;
  const cssHeight = Math.max(1, Math.round(cssWidth * (base.height / base.width)));
  const bitmap = await renderPageBitmap(pdf, 1, cssWidth, cssHeight, 1, new AbortController().signal);
  if (!bitmap) return '';
  try {
    return bitmap.toDataURL('image/jpeg', 0.82);
  } catch {
    return '';
  }
}

export async function renderPageBitmap(
  pdf: PDFDocumentProxy,
  pageNumber: number,
  cssWidth: number,
  cssHeight: number,
  dpr: number,
  signal: AbortSignal,
): Promise<HTMLCanvasElement | null> {
  if (signal.aborted || cssWidth < 1 || cssHeight < 1) return null;
  const pdfPage = await pdf.getPage(pageNumber);
  if (signal.aborted) {
    pdfPage.cleanup();
    return null;
  }

  const base = pdfPage.getViewport({ scale: 1 });
  const pixelRatio = renderPixelRatio(cssWidth, cssHeight, dpr);
  const viewport = pdfPage.getViewport({ scale: (cssWidth / base.width) * pixelRatio });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));

  const task = pdfPage.render({
    canvas,
    viewport,
    background: '#ffffff',
  });
  const cancel = () => task.cancel();
  if (signal.aborted) {
    cancel();
    pdfPage.cleanup();
    return null;
  }
  signal.addEventListener('abort', cancel);
  try {
    await task.promise;
    return canvas;
  } catch (error) {
    if (signal.aborted || isRenderCancel(error)) return null;
    throw error;
  } finally {
    signal.removeEventListener('abort', cancel);
    pdfPage.cleanup();
  }
}

function isRenderCancel(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('name' in error)) return false;
  const name = String(error.name);
  return name === 'RenderingCancelledException' || name === 'AbortException';
}


export async function getPageTextItems(
  pdf: PDFDocumentProxy,
  pageNumber: number,
  signal: AbortSignal,
): Promise<PdfTextItem[]> {
  if (signal.aborted) return [];
  const pdfPage = await pdf.getPage(pageNumber);
  if (signal.aborted) {
    pdfPage.cleanup();
    return [];
  }
  try {
    const content = await pdfPage.getTextContent();
    if (signal.aborted) return [];
    return itemsFromTextContent(content);
  } finally {
    pdfPage.cleanup();
  }
}
