import { useEffect, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { getPageTextItems } from '../lib/pdf.ts';
import { pageHasText, reflowPage, stitchBrokenEnd, type FlowBlock } from '../lib/reflow.ts';

const textCache = new WeakMap<PDFDocumentProxy, Map<number, FlowBlock[]>>();

function cachedBlocks(pdf: PDFDocumentProxy, page: number): FlowBlock[] | null {
  return textCache.get(pdf)?.get(page) ?? null;
}

function rememberBlocks(pdf: PDFDocumentProxy, page: number, blocks: FlowBlock[]) {
  let pages = textCache.get(pdf);
  if (!pages) {
    pages = new Map();
    textCache.set(pdf, pages);
  }
  pages.set(page, blocks);
  while (pages.size > 6) {
    const first = pages.keys().next().value;
    if (first === undefined) break;
    pages.delete(first);
  }
}

export function usePageText(
  pdf: PDFDocumentProxy | null,
  page: number,
  enabled: boolean,
): {
  status: 'idle' | 'loading' | 'ready' | 'error';
  blocks: FlowBlock[];
  hasText: boolean;
  retry: () => void;
} {
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>(enabled ? 'loading' : 'idle');
  const [blocks, setBlocks] = useState<FlowBlock[]>([]);
  const [nonce, setNonce] = useState(0);
  const [tracked, setTracked] = useState({ pdf, page, enabled });

  if (tracked.pdf !== pdf || tracked.page !== page || tracked.enabled !== enabled) {
    setTracked({ pdf, page, enabled });
    const hit = pdf && enabled ? cachedBlocks(pdf, page) : null;
    setBlocks(hit ?? []);
    setStatus(enabled && pdf ? (hit ? 'ready' : 'loading') : 'idle');
  }

  useEffect(() => {
    if (!pdf || !enabled) return;
    const abort = new AbortController();
    const doc = pdf;
    const target = page;
    void (async () => {
      try {
        const items = await getPageTextItems(doc, target, abort.signal);
        if (abort.signal.aborted) return;
        let next = reflowPage(items);
        if (target < doc.numPages) {
          const following = reflowPage(await getPageTextItems(doc, target + 1, abort.signal));
          if (abort.signal.aborted) return;
          next = stitchBrokenEnd(next, following);
        }
        rememberBlocks(doc, target, next);
        setBlocks(next);
        setStatus('ready');
      } catch {
        if (!abort.signal.aborted) {
          setBlocks([]);
          setStatus('error');
        }
      }
    })();
    return () => abort.abort();
  }, [pdf, page, enabled, nonce]);

  return {
    status,
    blocks,
    hasText: pageHasText(blocks),
    retry: () => {
      setStatus(pdf && enabled ? 'loading' : 'idle');
      setNonce((current) => current + 1);
    },
  };
}

export async function probeBookText(
  pdf: PDFDocumentProxy,
  pages: readonly number[],
  signal: AbortSignal,
): Promise<boolean> {
  const seen = new Set<number>();
  for (const page of pages) {
    if (page < 1 || seen.has(page) || signal.aborted) continue;
    seen.add(page);
    try {
      const items = await getPageTextItems(pdf, page, signal);
      if (signal.aborted) return false;
      if (pageHasText(reflowPage(items))) return true;
    } catch {
      // A single unreadable page does not decide the rest of the book.
    }
  }
  return false;
}
