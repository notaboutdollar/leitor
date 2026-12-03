import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const baseUrl = process.env.LEITOR_URL ?? 'http://127.0.0.1:43123';
const pdfPath = fileURLToPath(new URL('../fixtures/notas-de-campo.pdf', import.meta.url));
const introPath = fileURLToPath(new URL('../fixtures/introduction.pdf', import.meta.url));
const outDir = process.env.LEITOR_ARTIFACTS ?? '/opt/cursor/artifacts';
const shotsDir = process.env.LEITOR_SHOTS_DIR ?? '/workspace/leitor-shots-v5';
mkdirSync(outDir, { recursive: true });
mkdirSync(shotsDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/opt/google/chrome/chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

const pageErrors = [];
const consoleErrors = [];

try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(baseUrl);
  await page.evaluate(() => document.fonts.ready);
  await page.getByRole('heading', { name: 'Leitor de PDFs' }).waitFor();

  const viewport = await page.locator('meta[name="viewport"]').getAttribute('content');
  if (!viewport?.includes('user-scalable=no') || !viewport.includes('maximum-scale=1')) {
    throw new Error(`Viewport meta should lock browser zoom, got: ${viewport}`);
  }

  await page.locator('input[type="file"]').setInputFiles(pdfPath);
  const openBook = page.getByRole('button', { name: /Guia de leitura,/ });
  await openBook.waitFor();
  await openBook.click();

  await page.locator('.reader[data-mode="text"][data-page="1"]').waitFor();
  await page.getByRole('heading', { name: 'O começo' }).waitFor();
  await page.getByText('A leitura começa aqui.').waitFor();
  if (await page.locator('.reader .toast').count()) {
    throw new Error('Resume toast should not appear on the first open');
  }
  const defaultSize = await fontSizeOf(page);
  await openChrome(page);
  await page.getByRole('button', { name: 'Aumentar texto' }).click();
  await page.waitForFunction((previous) => {
    const root = document.querySelector('.reader');
    return Number(root?.getAttribute('data-font-size')) > previous;
  }, defaultSize);
  const largerSize = await fontSizeOf(page);
  if (largerSize <= defaultSize) throw new Error('Font size did not increase in text mode');
  await closeChrome(page);

  await page.keyboard.press('ArrowRight');
  await page.locator('.reader[data-mode="text"][data-page="2"]').waitFor();
  await page.getByText('Toque na direita para avançar.').waitFor();
  const scrolled = await page.locator('.text-pane').evaluate((node) => node.scrollTop);
  if (scrolled !== 0) throw new Error(`Text mode did not scroll to the top (scrollTop=${scrolled})`);

  await openChrome(page);
  await page.getByRole('button', { name: 'Página', exact: true }).click();
  await page.locator('.reader[data-mode="page"]').waitFor();
  await closeChrome(page);
  await waitForPaintedPage(page, 2);

  const first = await canvasSignature(page);
  await page.keyboard.press('ArrowRight');
  await waitForPaintedPage(page, 3);
  const second = await canvasSignature(page);
  if (first === second) throw new Error('Page turn did not change the rendered page');
  await goToLibrary(page);
  await page.getByRole('button', { name: /50% lido/ }).waitFor();
  await page.screenshot({ path: `${outDir}/library_mobile.png` });

  await page.getByRole('button', { name: /Guia de leitura,/ }).click();
  await page.locator('.reader[data-mode="page"]').waitFor();
  await waitForPaintedPage(page, 3);
  await page.getByRole('status').getByText('Você parou na página 3').waitFor();
  await openChrome(page);
  await page.getByRole('button', { name: 'Claro' }).click();
  await page.locator('.reader[data-theme="light"]').waitFor();
  await closeChrome(page);
  await waitForPaintedPage(page, 3);
  await page.screenshot({ path: `${outDir}/reader_light_mobile.png` });

  await openChrome(page);
  await page.getByRole('button', { name: 'Escuro' }).click();
  await page.locator('.reader[data-theme="dark"][data-chrome="open"]').waitFor();
  await page.getByText('3 de 6', { exact: true }).waitFor();
  await page.screenshot({ path: `${outDir}/reader_dark_bar_mobile.png` });

  const beforeZoom = await canvasPixelWidth(page);
  await page.getByRole('button', { name: 'Aumentar zoom' }).click();
  await page.getByText('125%').waitFor();
  await page.waitForFunction((previous) => {
    const canvas = document.querySelector('.page-canvas.is-shown');
    return canvas && canvas.width > previous && canvas.dataset.painted === '3';
  }, beforeZoom);
  const afterZoom = await canvasPixelWidth(page);
  if (afterZoom <= beforeZoom) throw new Error('Zoom did not re-render a larger bitmap');

  const markButton = page.getByRole('button', { name: 'Marcar página' });
  await markButton.click();
  await page.waitForFunction(() => document.querySelector('.bookmark')?.getAttribute('aria-pressed') === 'true');
  await openMarks(page);
  await page.getByRole('button', { name: /^Página 3\b/ }).waitFor();
  await page.locator('.reader .toast').waitFor({ state: 'hidden', timeout: 5000 }).catch(() => undefined);
  await page.screenshot({ path: `${shotsDir}/bookmarks-mobile.png` });
  await page.keyboard.press('Home');
  await waitForPaintedPage(page, 1);
  await openMarks(page);
  await page.getByRole('button', { name: /^Página 3\b/ }).click();
  await waitForPaintedPage(page, 3);
  await openMarks(page);
  await page.getByRole('button', { name: 'Remover marcador da página 3' }).click();
  await page.getByText('Nenhum marcador ainda').waitFor();
  if (await page.locator('.bookmark').getAttribute('aria-pressed') === 'true') {
    throw new Error('Bookmark toggle should be clear after removing the current page');
  }

  await page.setViewportSize({ width: 1280, height: 800 });
  await goToLibrary(page);
  await page.getByRole('button', { name: /50% lido/ }).waitFor();
  await page.screenshot({ path: `${outDir}/library_desktop.png` });

  if (pageErrors.length > 0) throw new Error(`Page errors:\n${pageErrors.join('\n')}`);
  if (consoleErrors.length > 0) throw new Error(`Console errors:\n${consoleErrors.join('\n')}`);

  await testTextSwipe(browser);
  await testPinchZoom(browser);
  await testLayoutAndBookmarks(browser);
  await testDesktopZoomPan(browser);

  console.log('e2e ok');
} finally {
  await browser.close();
}

async function testTextSwipe(browser) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openFixture(page, { mode: 'text' });
  await page.locator('.reader[data-mode="text"][data-page="1"]').waitFor();

  await swipeHorizontal(page, 'next');
  await page.locator('.reader[data-mode="text"][data-page="2"]').waitFor({ timeout: 4000 });

  const before = await page.locator('.reader').getAttribute('data-page');
  await dragVertical(page);
  await page.waitForTimeout(200);
  if ((await page.locator('.reader').getAttribute('data-page')) !== before) {
    throw new Error('A vertical drag in text mode should scroll, not turn the page');
  }

  await swipeHorizontal(page, 'prev');
  await page.locator('.reader[data-mode="text"][data-page="1"]').waitFor({ timeout: 4000 });

  if (errors.length > 0) throw new Error(`Swipe page errors:\n${errors.join('\n')}`);
  await context.close();
}

async function testPinchZoom(browser) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openFixture(page, { mode: 'page', pageNumber: 1 });
  await waitForPaintedPage(page, 1);
  await page.screenshot({ path: join(shotsDir, 'zoom-before.png') });

  const touchAction = await page.locator('.reader').evaluate((node) => getComputedStyle(node).touchAction);
  if (touchAction !== 'none') throw new Error(`Reader touch-action should be none, got ${touchAction}`);

  const focus = { x: 260, y: 320 };
  const sample = () =>
    page.evaluate((point) => {
      const sheet = document.querySelector('.sheet');
      const canvas = document.querySelector('.page-canvas.is-shown');
      const rect = sheet?.getBoundingClientRect();
      const context = canvas?.getContext('2d');
      let blank = true;
      if (canvas && context) {
        const mid = context.getImageData(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2), 1, 1).data;
        blank = (mid[0] ?? 0) + (mid[1] ?? 0) + (mid[2] ?? 0) === 0 && mid[3] === 0;
      }
      const ratioX = rect && rect.width ? (point.x - rect.left) / rect.width : null;
      const ratioY = rect && rect.height ? (point.y - rect.top) / rect.height : null;
      return {
        page: document.querySelector('.reader')?.getAttribute('data-page'),
        width: canvas?.width ?? 0,
        painted: canvas?.dataset.painted,
        left: rect?.left ?? 0,
        top: rect?.top ?? 0,
        height: rect?.height ?? 0,
        ratioX,
        ratioY,
        blank,
        shown: document.querySelectorAll('.page-canvas.is-shown').length,
      };
    }, focus);

  const before = await sample();

  const cdp = await page.context().newCDPSession(page);
  await pinchWithCdp(cdp, { x: focus.x, y: focus.y, startSpan: 70, endSpan: 190, steps: 16 });

  if ((await page.locator('.reader').getAttribute('data-page')) !== before.page) {
    throw new Error('A pinch should not turn the page');
  }

  const mid = await sample();
  if (mid.ratioX == null || before.ratioX == null) throw new Error('Could not measure the pinch focus');
  if (Math.abs(mid.ratioX - before.ratioX) > 0.06 || Math.abs(mid.ratioY - before.ratioY) > 0.06) {
    throw new Error(
      `Pinch did not stay centered on the fingers (before ${before.ratioX.toFixed(3)},${before.ratioY.toFixed(3)} mid ${mid.ratioX.toFixed(3)},${mid.ratioY.toFixed(3)})`,
    );
  }

  await page.waitForFunction((previous) => {
    const canvas = document.querySelector('.page-canvas.is-shown');
    const sheet = document.querySelector('.sheet');
    if (!canvas || !sheet) return false;
    return canvas.width > previous && canvas.dataset.painted === '1' && sheet.getAttribute('data-hidden') !== 'true';
  }, before.width, { timeout: 6000 });

  const after = await sample();

  if (after.blank) throw new Error('Crisp canvas swap left a blank page');
  if (after.shown !== 1) throw new Error('Expected exactly one shown page canvas');
  if (Math.abs(after.ratioX - mid.ratioX) > 0.04 || Math.abs(after.ratioY - mid.ratioY) > 0.04) {
    throw new Error(
      `Crisp swap jumped the page (mid ${mid.ratioX.toFixed(3)},${mid.ratioY.toFixed(3)} after ${after.ratioX.toFixed(3)},${after.ratioY.toFixed(3)})`,
    );
  }
  if (after.width <= before.width) throw new Error('Zoom did not re-render a larger bitmap after pinch');

  await page.screenshot({ path: join(shotsDir, 'zoom-after.png') });

  const midPage = await page.locator('.reader').getAttribute('data-page');
  const box = await page.locator('.stage').boundingBox();
  if (!box) throw new Error('Tap surface missing');
  await page.mouse.move(box.x + box.width - 10, box.y + box.height * 0.6);
  await page.mouse.down();
  await page.mouse.move(box.x + 40, box.y + box.height * 0.6, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  if ((await page.locator('.reader').getAttribute('data-page')) !== midPage) {
    throw new Error('A horizontal drag should pan, not turn, while zoomed in');
  }

  if (errors.length > 0) throw new Error(`Zoom page errors:\n${errors.join('\n')}`);
  await context.close();
}



async function testDesktopZoomPan(browser) {
  const panShots = process.env.LEITOR_PAN_SHOTS ?? '/workspace/leitor-shots-v6';
  mkdirSync(panShots, { recursive: true });
  const sizes = [
    { name: '1024', width: 1024, height: 762 },
    { name: '1280', width: 1280, height: 800 },
  ];

  for (const size of sizes) {
    const context = await browser.newContext({
      viewport: { width: size.width, height: size.height },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(baseUrl);
    await page.evaluate(() => document.fonts.ready);
    await page.getByRole('heading', { name: 'Leitor de PDFs' }).waitFor();
    await page.locator('input[type="file"]').setInputFiles(introPath);
    const openBook = page.getByRole('button', { name: /AI Superpowers,/ });
    await openBook.waitFor();
    await openBook.click();
    await page.locator('.reader[data-mode="text"]').waitFor();
    await openChrome(page);
    await page.getByRole('button', { name: 'Página', exact: true }).click();
    await page.locator('.reader[data-mode="page"][data-chrome="open"]').waitFor();
    await waitForPaintedPage(page, 1);

    for (const label of ['125%', '150%', '175%']) {
      await page.getByRole('button', { name: 'Aumentar zoom' }).click();
      await page.getByText(label, { exact: true }).waitFor();
    }
    await page.locator('.reader[data-zoom="1.75"]').waitFor();
    await waitForPaintedPage(page, 1);
    await page.locator('.stage.is-pannable').waitFor();

    const startOffset = await page.locator('.reader').getAttribute('data-offset-y');
    const startPage = await page.locator('.reader').getAttribute('data-page');
    await page.screenshot({ path: join(panShots, `zoom-scroll-before-${size.name}.png`) });

    const box = await page.locator('.stage').boundingBox();
    if (!box) throw new Error('Stage missing');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 480);
    await page.waitForFunction((previous) => {
      const y = Number(document.querySelector('.reader')?.getAttribute('data-offset-y'));
      return Number.isFinite(y) && y < Number(previous);
    }, startOffset, { timeout: 4000 });

    let reached = false;
    for (let step = 0; step < 24; step += 1) {
      reached = await page.evaluate(() => {
        const sheet = document.querySelector('.sheet')?.getBoundingClientRect();
        const bar = document.querySelector('.bottombar')?.getBoundingClientRect();
        if (!sheet || !bar) return false;
        return sheet.bottom <= bar.top + 2;
      });
      if (reached) break;
      await page.mouse.wheel(0, 900);
    }
    if (!reached) throw new Error(`Wheel could not reveal the page bottom at ${size.name}`);
    if ((await page.locator('.reader').getAttribute('data-page')) !== startPage) {
      throw new Error('Wheel should not turn the page');
    }
    await page.screenshot({ path: join(panShots, `zoom-scroll-after-${size.name}.png`) });

    const atBottom = await page.locator('.reader').getAttribute('data-offset-y');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.4);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.75, { steps: 12 });
    await page.mouse.up();
    await page.waitForFunction((previous) => {
      const y = Number(document.querySelector('.reader')?.getAttribute('data-offset-y'));
      return Number.isFinite(y) && y > Number(previous);
    }, atBottom, { timeout: 4000 });

    const zoomBefore = Number(await page.locator('.reader').getAttribute('data-zoom'));
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -240);
    await page.keyboard.up('Control');
    await page.waitForFunction((previous) => {
      return Number(document.querySelector('.reader')?.getAttribute('data-zoom')) > previous;
    }, zoomBefore, { timeout: 4000 });

    if (errors.length > 0) throw new Error(`Desktop pan ${size.name} errors:\n${errors.join('\n')}`);
    await context.close();
  }
}

async function testLayoutAndBookmarks(browser) {
  const sizes = [
    { name: 'desktop-1024', width: 1024, height: 762 },
    { name: 'desktop-1280', width: 1280, height: 800 },
    { name: 'desktop-1920', width: 1920, height: 1080 },
    { name: 'mobile-390', width: 390, height: 844 },
  ];

  for (const size of sizes) {
    const context = await browser.newContext({
      viewport: { width: size.width, height: size.height },
      deviceScaleFactor: 1,
      hasTouch: size.width < 800,
      isMobile: size.width < 800,
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(baseUrl);
    await page.evaluate(() => document.fonts.ready);
    await page.getByRole('heading', { name: 'Leitor de PDFs' }).waitFor();
    await page.locator('input[type="file"]').setInputFiles(introPath);
    const openBook = page.getByRole('button', { name: /AI Superpowers,/ });
    await openBook.waitFor();
    await openBook.click();
    await page.locator('.reader[data-mode="text"][data-page="1"]').waitFor();
    const heading = page.locator('.text-flow').getByText('Introduction', { exact: true });
    await heading.waitFor();
    await openChrome(page);
    await page.waitForFunction(() => Number(document.querySelector('.reader')?.getAttribute('data-chrome-top')) > 20);
    await assertTextClearsChrome(page, 'Introduction');
    await page.locator('.text-pane').evaluate((node) => {
      node.scrollTop = 0;
    });
    await page.screenshot({ path: join(shotsDir, `text-chrome-${size.name}.png`) });
    if (size.name === 'desktop-1024') {
      await page.locator('.text-pane').evaluate((node) => {
        node.scrollTop = node.scrollHeight;
      });
      await page.screenshot({ path: join(shotsDir, 'text-chrome-desktop-1024-bottom.png') });
      await page.locator('.text-pane').evaluate((node) => {
        node.scrollTop = 0;
      });
    }

    await page.getByRole('button', { name: 'Página', exact: true }).click();
    await page.locator('.reader[data-mode="page"][data-chrome="open"]').waitFor();
    await waitForPaintedPage(page, 1);
    await assertPageFitsChrome(page);
    await page.screenshot({ path: join(shotsDir, `page-chrome-${size.name}.png`) });

    if (errors.length > 0) throw new Error(`Layout ${size.name} errors:\n${errors.join('\n')}`);
    await context.close();
  }

  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(baseUrl);
  await page.evaluate(() => document.fonts.ready);
  await page.getByRole('heading', { name: 'Leitor de PDFs' }).waitFor();
  await page.locator('input[type="file"]').setInputFiles(introPath);
  const openBook = page.getByRole('button', { name: /AI Superpowers,/ });
  await openBook.waitFor();
  await openBook.click();
  await page.locator('.reader[data-mode="text"][data-page="1"]').waitFor();
  await openChrome(page);
  await page.getByRole('button', { name: 'Marcar página' }).click();
  await page.waitForFunction(() => document.querySelector('.bookmark')?.getAttribute('aria-pressed') === 'true');
  await openMarks(page);
  await page.getByRole('button', { name: /^Página 1\b/ }).waitFor();
  await page.locator('.mark-snippet').filter({ hasText: 'This book is about a shift' }).waitFor();
  await page.screenshot({ path: join(shotsDir, 'bookmarks-desktop.png') });
  await page.keyboard.press('ArrowRight');
  await page.locator('.reader[data-page="2"]').waitFor();
  await openChrome(page);
  await page.getByRole('button', { name: 'Marcar página' }).click();
  await page.waitForFunction(() => document.querySelector('.bookmark')?.getAttribute('aria-pressed') === 'true');
  await openMarks(page);
  await page.getByRole('button', { name: /^Página 2\b/ }).waitFor();
  await page.getByRole('button', { name: /^Página 1\b/ }).click();
  await page.locator('.reader[data-page="1"]').waitFor();
  await openMarks(page);
  await page.getByRole('button', { name: 'Remover marcador da página 2' }).click();
  await page.getByRole('button', { name: 'Remover marcador da página 2' }).waitFor({ state: 'detached' });
  await page.getByRole('button', { name: /^Página 1\b/ }).waitFor();
  if (await page.getByRole('button', { name: /^Página 2\b/ }).count()) {
    throw new Error('Removed bookmark should leave the list');
  }
  await page.getByRole('button', { name: 'Remover marcador da página 1' }).click();
  await page.getByText('Nenhum marcador ainda').waitFor();
  await context.close();
}

async function assertTextClearsChrome(page, title) {
  const report = await page.evaluate((expected) => {
    const pane = document.querySelector('.text-pane');
    const topbar = document.querySelector('.topbar');
    const bottombar = document.querySelector('.bottombar');
    const nodes = [...document.querySelectorAll('.text-flow h2, .text-flow p')];
    const heading = nodes.find((node) => (node.textContent ?? '').trim() === expected) ?? nodes[0];
    const last = nodes.at(-1);
    if (!pane || !topbar || !bottombar || !heading || !last) {
      return { ok: false, reason: 'missing nodes' };
    }
    pane.scrollTop = 0;
    const topGap = heading.getBoundingClientRect().top - topbar.getBoundingClientRect().bottom;
    const headingHeight = heading.getBoundingClientRect().height;
    const start = pane.scrollTop;
    pane.scrollTop = pane.scrollHeight;
    const lastBox = last.getBoundingClientRect();
    const bottomGap = bottombar.getBoundingClientRect().top - lastBox.bottom;
    const scrolled = pane.scrollHeight > pane.clientHeight + 8;
    pane.scrollTop = start;
    return {
      ok: topGap >= 2 && headingHeight > 10 && (!scrolled || bottomGap >= 2) && bottomGap >= 2,
      topGap,
      bottomGap,
      headingHeight,
      scrolled,
      heading: (heading.textContent ?? '').trim(),
    };
  }, title);
  if (!report.ok) {
    throw new Error(`Text was covered by chrome: ${JSON.stringify(report)}`);
  }
}

async function assertPageFitsChrome(page) {
  const report = await page.evaluate(() => {
    const sheet = document.querySelector('.sheet');
    const topbar = document.querySelector('.topbar');
    const bottombar = document.querySelector('.bottombar');
    if (!sheet || !topbar || !bottombar) return { ok: false, reason: 'missing nodes' };
    const pageBox = sheet.getBoundingClientRect();
    const topGap = pageBox.top - topbar.getBoundingClientRect().bottom;
    const bottomGap = bottombar.getBoundingClientRect().top - pageBox.bottom;
    return { ok: topGap >= -1 && bottomGap >= -1, topGap, bottomGap, height: pageBox.height };
  });
  if (!report.ok) {
    throw new Error(`Page mode was cut by chrome: ${JSON.stringify(report)}`);
  }
}

async function openFixture(page, { mode = 'text', pageNumber = 1 } = {}) {
  await page.goto(baseUrl);
  await page.evaluate(() => document.fonts.ready);
  await page.getByRole('heading', { name: 'Leitor de PDFs' }).waitFor();
  await page.locator('input[type="file"]').setInputFiles(pdfPath);
  const openBook = page.getByRole('button', { name: /Guia de leitura,/ });
  await openBook.waitFor();
  await openBook.click();
  await page.locator('.reader[data-mode]').waitFor();
  if (mode === 'page') {
    await openChrome(page);
    await page.getByRole('button', { name: 'Página', exact: true }).click();
    await page.locator('.reader[data-mode="page"]').waitFor();
    await closeChrome(page);
    await waitForPaintedPage(page, Number(await page.locator('.reader').getAttribute('data-page')));
  }
  if (pageNumber !== 1) {
    await page.evaluate((target) => {
      const input = document.querySelector('input[type="range"]');
      if (input) return;
      document.querySelector('.reader')?.setAttribute('data-page', String(target));
    }, pageNumber);
  }
}

async function setTheme(page, theme) {
  const current = await page.locator('.reader').getAttribute('data-theme');
  if (current === theme) return;
  const labels = { light: 'Claro', sepia: 'Sépia', dark: 'Escuro' };
  await openChrome(page);
  await page.getByRole('button', { name: labels[theme] }).click();
  await page.locator(`.reader[data-theme="${theme}"]`).waitFor();
  await closeChrome(page);
}

async function pinchWithCdp(cdp, { x, y, startSpan, endSpan, steps }) {
  const points = (span) => [
    { id: 1, x: x - span / 2, y, radiusX: 6, radiusY: 6, force: 1 },
    { id: 2, x: x + span / 2, y, radiusX: 6, radiusY: 6, force: 1 },
  ];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(startSpan) });
  for (let i = 1; i <= steps; i += 1) {
    const span = startSpan + ((endSpan - startSpan) * i) / steps;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(span) });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function fontSizeOf(page) {
  return page.locator('.reader').evaluate((node) => Number(node.getAttribute('data-font-size')));
}

async function canvasPixelWidth(page) {
  return page.locator('.page-canvas.is-shown').evaluate((node) => node.width);
}



async function goToLibrary(page) {
  const heading = page.getByRole('heading', { name: 'Leitor de PDFs' });
  if (await heading.isVisible()) return;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await page.keyboard.press('Escape');
    try {
      await heading.waitFor({ timeout: 700 });
      return;
    } catch {
      /* marks or chrome may still be open */
    }
  }
  await heading.waitFor();
}

async function openMarks(page) {
  await openChrome(page);
  const button = page.getByRole('button', { name: 'Marcadores', exact: true });
  if ((await button.getAttribute('aria-expanded')) !== 'true') {
    await button.click();
  }
  await page.locator('.marks').waitFor();
}

async function openChrome(page) {
  await setChrome(page, 'open');
}

async function closeChrome(page) {
  await setChrome(page, 'closed');
}

async function setChrome(page, state) {
  if ((await page.locator('.reader').getAttribute('data-chrome')) === state) return;
  const box = await page.locator('.reader').boundingBox();
  if (!box) throw new Error('Reader missing');
  for (const ratio of [0.42, 0.38, 0.5]) {
    await page.mouse.click(box.x + box.width / 2, box.y + box.height * ratio);
    try {
      await page.locator(`.reader[data-chrome="${state}"]`).waitFor({ timeout: 800 });
      return;
    } catch {
      if ((await page.locator('.reader').getAttribute('data-chrome')) === state) return;
    }
  }
  throw new Error(`Could not set chrome to ${state}`);
}

async function waitForPaintedPage(page, number) {
  await page.waitForFunction((expected) => {
    const root = document.querySelector('.reader');
    const canvas = document.querySelector('.page-canvas.is-shown');
    const sheet = document.querySelector('.sheet');
    if (!root || !canvas || !sheet) return false;
    if (root.getAttribute('data-page') !== String(expected)) return false;
    if (root.getAttribute('data-mode') !== 'page') return false;
    if (canvas.dataset.painted !== String(expected)) return false;
    if (sheet.getAttribute('data-hidden') === 'true') return false;
    if (canvas.width < 20 || canvas.height < 20) return false;
    const context = canvas.getContext('2d');
    if (!context) return false;
    let min = 765;
    let max = 0;
    for (let y = 0; y < canvas.height; y += 24) {
      for (let x = 0; x < canvas.width; x += 24) {
        const pixel = context.getImageData(x, y, 1, 1).data;
        const tone = (pixel[0] ?? 0) + (pixel[1] ?? 0) + (pixel[2] ?? 0);
        min = Math.min(min, tone);
        max = Math.max(max, tone);
      }
    }
    return max - min > 40;
  }, number);
}

async function canvasSignature(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector('.page-canvas.is-shown');
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return '';
    const points = [];
    for (let i = 0; i < 8; i += 1) {
      const x = Math.floor((canvas.width * (i + 1)) / 9);
      const y = Math.floor(canvas.height * 0.08);
      const pixel = context.getImageData(x, y, 1, 1).data;
      points.push(pixel[0], pixel[1], pixel[2]);
    }
    return points.join(',');
  });
}


async function swipeHorizontal(page, direction) {
  const box = await swipeSurface(page);
  const y = box.y + box.height * 0.5;
  const from = direction === 'next' ? box.x + box.width * 0.85 : box.x + box.width * 0.15;
  const to = direction === 'next' ? box.x + box.width * 0.15 : box.x + box.width * 0.85;
  await page.mouse.move(from, y);
  await page.mouse.down();
  await page.mouse.move(to, y, { steps: 12 });
  await page.mouse.up();
}

async function dragVertical(page) {
  const box = await swipeSurface(page);
  const x = box.x + box.width * 0.5;
  await page.mouse.move(x, box.y + box.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(x, box.y + box.height * 0.75, { steps: 10 });
  await page.mouse.up();
}

async function swipeSurface(page) {
  const mode = await page.locator('.reader').getAttribute('data-mode');
  const target = mode === 'text' ? page.locator('.text-pane') : page.locator('.stage');
  const box = await target.boundingBox();
  if (!box) throw new Error('Swipe surface missing');
  return box;
}

