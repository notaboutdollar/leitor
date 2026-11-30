import { mkdirSync, renameSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const baseUrl = process.env.LEITOR_URL ?? 'http://127.0.0.1:43123';
const pdfPath = fileURLToPath(new URL('../fixtures/notas-de-campo.pdf', import.meta.url));
const outDir = process.env.LEITOR_ARTIFACTS ?? '/opt/cursor/artifacts';
const shotsDir = process.env.LEITOR_SHOTS_DIR ?? '/workspace/leitor-shots-v4';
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
  await page.getByRole('heading', { name: 'Leitor' }).waitFor();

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
  const scrolled = await page.locator('.turn-over .text-pane').evaluate((node) => node.scrollTop);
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
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /50% lido/ }).waitFor();
  await page.screenshot({ path: `${outDir}/library_mobile.png` });

  await page.getByRole('button', { name: /Guia de leitura,/ }).click();
  await page.locator('.reader[data-mode="page"]').waitFor();
  await waitForPaintedPage(page, 3);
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
    const canvas = document.querySelector('.turn-over .page-canvas.is-shown');
    return canvas && canvas.width > previous && canvas.dataset.painted === '3';
  }, beforeZoom);
  const afterZoom = await canvasPixelWidth(page);
  if (afterZoom <= beforeZoom) throw new Error('Zoom did not re-render a larger bitmap');

  await page.getByRole('button', { name: 'Marcar esta página' }).click();
  await page.getByRole('button', { name: 'Remover marcador' }).waitFor();
  await page.getByRole('button', { name: 'Marcadores' }).click();
  await page.keyboard.press('Home');
  await waitForPaintedPage(page, 1);
  await page.getByRole('button', { name: 'Página 3' }).click();
  await waitForPaintedPage(page, 3);

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.keyboard.press('Escape');
  await page.getByRole('heading', { name: 'Leitor' }).waitFor();
  await page.getByRole('button', { name: /50% lido/ }).waitFor();
  await page.screenshot({ path: `${outDir}/library_desktop.png` });

  if (pageErrors.length > 0) throw new Error(`Page errors:\n${pageErrors.join('\n')}`);
  if (consoleErrors.length > 0) throw new Error(`Console errors:\n${consoleErrors.join('\n')}`);

  await captureCurlEvidence(browser);
  await testPinchZoom(browser);

  console.log('e2e ok');
} finally {
  await browser.close();
}

async function captureCurlEvidence(browser) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    recordVideo: { dir: shotsDir, size: { width: 390, height: 844 } },
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openFixture(page, { mode: 'text' });

  await holdCurl(page, { progress: 0.58 });
  await page.screenshot({ path: join(shotsDir, 'curl-texto-dark.png') });
  await page.mouse.up();
  await page.locator('.reader[data-page="2"]').waitFor({ timeout: 4000 });
  await page.locator('.reader:not([data-curl])').waitFor();
  await page.waitForTimeout(600);

  await setTheme(page, 'sepia');
  await holdCurl(page, { progress: 0.58 });
  await page.screenshot({ path: join(shotsDir, 'curl-texto-sepia.png') });
  await page.mouse.up();
  await page.locator('.reader[data-page="3"]').waitFor({ timeout: 4000 });
  await page.locator('.reader:not([data-curl])').waitFor();
  await page.waitForTimeout(600);

  await openChrome(page);
  await page.getByRole('button', { name: 'Página', exact: true }).click();
  await page.locator('.reader[data-mode="page"]').waitFor();
  await closeChrome(page);
  await waitForPaintedPage(page, 3);

  const before = await page.locator('.reader').getAttribute('data-page');
  await holdCurl(page, { progress: 0.15 });
  const mid = Number(await page.locator('.turn').getAttribute('data-curl-progress'));
  if (!(mid > 0 && mid < 0.3)) throw new Error(`Expected a short curl under the threshold, got ${mid}`);
  await page.mouse.up();
  await page.locator('.reader:not([data-curl])').waitFor();
  if ((await page.locator('.reader').getAttribute('data-page')) !== before) {
    throw new Error('A short curl should spring back without turning the page');
  }

  await holdCurl(page, { progress: 0.58 });
  await page.screenshot({ path: join(shotsDir, 'curl-pagina.png') });
  await page.mouse.up();
  await page.locator('.reader[data-page="4"]').waitFor({ timeout: 4000 });
  await waitForPaintedPage(page, 4);

  await page.locator('.text-pane, .tap').evaluate((node) => {
    node.style.animation = 'none';
  }).catch(() => undefined);
  await page.waitForTimeout(200);
  await page.keyboard.press('ArrowLeft');
  await page.locator('.reader[data-curl="prev"], .reader[data-page="3"]').waitFor();
  await waitForPaintedPage(page, 3);

  if (errors.length > 0) throw new Error(`Curl page errors:\n${errors.join('\n')}`);
  await page.close();
  await context.close();
  const videos = readdirSync(shotsDir).filter((name) => name.endsWith('.webm'));
  if (videos.length > 0) {
    renameSync(join(shotsDir, videos[videos.length - 1]), join(shotsDir, 'page-turn.webm'));
  }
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
      const canvas = document.querySelector('.turn-over .page-canvas.is-shown');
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
        shown: document.querySelectorAll('.turn-over .page-canvas.is-shown').length,
      };
    }, focus);

  const before = await sample();

  const cdp = await page.context().newCDPSession(page);
  await pinchWithCdp(cdp, { x: focus.x, y: focus.y, startSpan: 70, endSpan: 190, steps: 16 });

  if ((await page.locator('.reader').getAttribute('data-curl'))) {
    throw new Error('A pinch should not start a page curl');
  }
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
    const canvas = document.querySelector('.turn-over .page-canvas.is-shown');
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
  const box = await page.locator('.tap').boundingBox();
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

async function openFixture(page, { mode = 'text', pageNumber = 1 } = {}) {
  await page.goto(baseUrl);
  await page.evaluate(() => document.fonts.ready);
  await page.getByRole('heading', { name: 'Leitor' }).waitFor();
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

async function holdCurl(page, { progress, from = 'top-right' }) {
  const mode = await page.locator('.reader').getAttribute('data-mode');
  if (mode === 'text') {
    await page.locator('.turn-under .text-flow h2, .turn-under .text-flow p').first().waitFor({ timeout: 4000 });
  }
  const surface = await curlSurface(page);
  const box = await surface.boundingBox();
  if (!box) throw new Error('Curl surface missing');
  const yRatio = from === 'top-right' ? 0.32 : 0.78;
  const y = box.y + box.height * yRatio;
  const startX = box.x + box.width - 6;
  const endX = box.x + box.width * (1 - progress);
  await page.mouse.move(startX, y);
  await page.mouse.down();
  const steps = 16;
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    await page.mouse.move(startX + (endX - startX) * t, y + 10 * t);
  }
  await page.locator('.reader[data-curl="next"]').waitFor({ timeout: 2000 });
  const value = Number(await page.locator('.turn').getAttribute('data-curl-progress'));
  if (!(value > 0.12)) throw new Error(`Curl did not follow the finger (progress=${value})`);
}

async function curlSurface(page) {
  const mode = await page.locator('.reader').getAttribute('data-mode');
  return mode === 'text' ? page.locator('.turn-over .text-pane') : page.locator('.tap');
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
  return page.locator('.turn-over .page-canvas.is-shown').evaluate((node) => node.width);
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
    const canvas = document.querySelector('.turn-over .page-canvas.is-shown');
    const sheet = document.querySelector('.sheet');
    if (!root || !canvas || !sheet) return false;
    if (root.getAttribute('data-page') !== String(expected)) return false;
    if (root.getAttribute('data-mode') !== 'page') return false;
    if (root.getAttribute('data-curl')) return false;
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
    const canvas = document.querySelector('.turn-over .page-canvas.is-shown');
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

