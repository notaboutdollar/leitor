# Leitor

Leitor is an offline PDF reader for the browser. The interface is in Brazilian Portuguese. Books, reading position, zoom, bookmarks, and the theme stay in this browser (IndexedDB; a copy of the theme also sits in localStorage so the first frame opens in it). There is no account, server, or database.

## Run

```bash
npm install
npm run dev
```

Open the printed local URL. Add a PDF from the library, or drop one on the window.

```bash
npm test          # storage, progress, and gesture logic
npm run lint
npm run typecheck
npm run build
npm run preview   # installable build, with the service worker
```

The dev server does not register a service worker. Offline use and installation apply to the production build: open it once online, then it loads from the cache.

A six-page sample lives at `fixtures/notas-de-campo.pdf`. Regenerate it with `node scripts/make-sample-pdf.mjs`.

The app icons (`public/icon.svg`, `public/favicon.svg`, and the PNGs in the manifest) come from one drawing in `scripts/make-icons.mjs`. Run `node scripts/make-icons.mjs` to redraw them; it renders the PNGs with a Chromium-based browser (set `CHROME_PATH` if it is not found). The browser check in `scripts/e2e.mjs` reads `CHROME_PATH` and `LEITOR_ARTIFACTS` the same way.

## What it does

- Library as a shelf: covers of page 1 with a thin progress bar under each, "Continuar lendo" for the book read last, file picker and desktop drag-and-drop
- One page at a time, fitted to the screen, with the next page drawn ahead of the turn and a short slide when it turns (a fade with reduced motion)
- Tap the side thirds, swipe, or use the arrow keys to turn; tap the center for the bars
- Light, sepia, and dark themes that tint the whole interface, picked from swatches in the reader or at the foot of the library (on the page, sepia is a paper tone and dark inverts it)
- Zoom buttons and pinch, remembered per book; when the page is larger than the screen, drag to pan
- Bookmark the current page and jump back to it
- Sharp rendering on high-density screens

## Limits

- The page is a canvas, so text cannot be selected and links inside the PDF are not clickable
- Password-protected PDFs are refused
- Dark mode inverts the page, including photographs
- Pinch zoom is centered on the page
- Files never leave the browser, and a full storage quota blocks new books
- Very large PDFs can be slow to open and draw
