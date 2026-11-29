import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const baseUrl = process.env.LEITOR_URL ?? 'http://127.0.0.1:43123';
const pdfPath = fileURLToPath(new URL('../fixtures/notas-de-campo.pdf', import.meta.url));
const outDir = process.env.LEITOR_ARTIFACTS ?? '/opt/cursor/artifacts';
mkdirSync(outDir, { recursive: true });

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

  await page.locator('input[type="file"]').setInputFiles(pdfPath);
  const openBook = page.getByRole('button', { name: /Guia de leitura,/ });
  await openBook.waitFor();
  await openBook.click();
  await waitForPaintedPage(page, 1);
  const first = await canvasSignature(page);
  await page.keyboard.press('ArrowRight');
  await waitForPaintedPage(page, 2);
  const second = await canvasSignature(page);
  if (first === second) throw new Error('Page turn did not change the rendered page');
  await page.keyboard.press('ArrowRight');
  await waitForPaintedPage(page, 3);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /50% lido/ }).waitFor();
  await page.screenshot({ path: `${outDir}/library_mobile.png` });

  await page.getByRole('button', { name: /Guia de leitura,/ }).click();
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

  await page.getByRole('button', { name: 'Aumentar zoom' }).click();
  await page.getByText('125%').waitFor();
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
  console.log('e2e ok');
} finally {
  await browser.close();
}

async function openChrome(page) {
  await setChrome(page, 'open');
}

async function closeChrome(page) {
  await setChrome(page, 'closed');
}

async function setChrome(page, state) {
  if ((await page.locator('.reader').getAttribute('data-chrome')) === state) return;
  const box = await page.locator('.tap').boundingBox();
  if (!box) throw new Error('Tap layer missing');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.locator(`.reader[data-chrome="${state}"]`).waitFor();
}

async function waitForPaintedPage(page, number) {
  await page.waitForFunction((expected) => {
    const root = document.querySelector('.reader');
    const canvas = document.querySelector('canvas');
    const sheet = document.querySelector('.sheet');
    if (!root || !canvas || !sheet) return false;
    if (root.getAttribute('data-page') !== String(expected)) return false;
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
    const canvas = document.querySelector('canvas');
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
