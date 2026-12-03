# Leitor de PDFs

leitordepdfs is an offline PDF reader for the browser. The interface is in Brazilian Portuguese. Books, reading position, zoom, bookmarks, and the theme stay in this browser (IndexedDB; a copy of the theme also sits in localStorage so the first frame opens in it). There is no account, server, or database.

## Run

```bash
npm install
npm run dev
```

Open the printed local URL. Add a PDF from the library, or drop one on the window.

```bash
npm test          # storage, progress, reflow, and gesture logic
npm run lint
npm run typecheck
npm run build
npm run preview   # installable build, with the service worker
```

The dev server does not register a service worker. Offline use and installation apply to the production build: open it once online, then it loads from the cache.

A six-page sample lives at `fixtures/notas-de-campo.pdf` (`node scripts/make-sample-pdf.mjs`). A longer Portuguese prose sample, with small justified type and wide margins, is `fixtures/o-rio-e-a-lampada.pdf` (`node scripts/make-prose-pdf.mjs`).

The app icons (`public/icon.svg`, `public/favicon.svg`, and the PNGs in the manifest) come from one drawing in `scripts/make-icons.mjs`. Run `node scripts/make-icons.mjs` to redraw them; it renders the PNGs with a Chromium-based browser (set `CHROME_PATH` if it is not found). The browser check in `scripts/e2e.mjs` reads `CHROME_PATH` and `LEITOR_ARTIFACTS` the same way.

## What it does

- Library as a shelf: covers of page 1 with a thin progress bar under each, "Continuar lendo" for the book read last, file picker and desktop drag-and-drop
- Text mode rebuilds each PDF page as reflowable HTML (Literata, adjustable type size and line spacing) and is the default when the book has extractable text; switch back to Página to see the original layout
- One page at a time in either mode, with the next page drawn ahead of the turn in page mode and a short slide when it turns (a fade with reduced motion)
- Tap the side thirds, swipe, or use the arrow keys to turn; tap the center for the bars
- Light, sepia, and dark themes that tint the whole interface, picked from swatches in the reader or at the foot of the library (on the page, sepia is a paper tone and dark inverts it)
- Zoom buttons and pinch in page mode, remembered per book; after a pinch or zoom the page is redrawn at the zoomed resolution so type stays sharp; drag to pan, double-tap to reset
- A fullscreen button (hidden where the Fullscreen API is missing, such as iOS Safari)
- Bookmark the current page and jump back to it
- Sharp rendering on high-density screens

## Limits

- Page mode is a canvas, so that view cannot select text and links inside the PDF are not clickable; text mode can miss or reorder text in unusual layouts (multiple columns, footnotes, scanned pages)
- Scanned pages with no text layer have to be read in Página; pinch-zoom there re-renders a sharper bitmap, with a cap so huge zooms do not exhaust memory
- Password-protected PDFs are refused
- Dark mode inverts the page, including photographs
- Pinch zoom is centered on the page
- Files never leave the browser, and a full storage quota blocks new books
- Very large PDFs can be slow to open and draw
