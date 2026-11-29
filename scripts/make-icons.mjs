// Draws the Leitor icons from one vector artwork: public/icon.svg, public/favicon.svg,
// and the PNGs listed in the manifest. The PNGs are rendered by a Chromium-based
// browser through playwright-core. Set CHROME_PATH to pick the browser binary.
//
//   node scripts/make-icons.mjs
import { existsSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const publicDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');

const LINES_Y = [206, 236, 266, 296, 326];

/** The open book with a copper ribbon, drawn on a 512 grid. */
function book({ detail }) {
  const leftLines = LINES_Y.map((y, index) => {
    const end = index === LINES_Y.length - 1 ? 200 : 234;
    return `M138 ${y}Q${(138 + end) / 2} ${y - 8} ${end} ${y + 6}`;
  }).join('');
  const rightLines = LINES_Y.map((y, index) => {
    const start = index === LINES_Y.length - 1 ? 312 : 278;
    return `M${start} ${y + 6}Q${(start + 374) / 2} ${y - 8} 374 ${y}`;
  }).join('');
  return `
    ${detail ? '<ellipse cx="256" cy="398" rx="150" ry="13" fill="#000" opacity="0.32" filter="url(#soft)"/>' : ''}
    <path d="M256 196C222 172 162 166 104 174V366C162 358 222 366 256 390C290 366 350 358 408 366V174C350 166 290 172 256 196Z" fill="#c9b293"/>
    <path d="M256 184C222 160 166 152 112 160V352C166 344 222 352 256 376Z" fill="url(#pageL)"/>
    <path d="M256 184C290 160 346 152 400 160V352C346 344 290 352 256 376Z" fill="url(#pageR)"/>
    <path d="M256 186V374" stroke="#b69f80" stroke-width="${detail ? 2 : 5}" stroke-linecap="round"/>
    ${detail ? `<path d="${leftLines}${rightLines}" fill="none" stroke="#3a3028" stroke-opacity="0.2" stroke-width="7" stroke-linecap="round"/>` : ''}
    <path d="M318 154H344V408L331 393L318 408Z" fill="url(#ribbon)"/>
    <path d="M318 154H322.5V403L318 408Z" fill="#000" opacity="0.12"/>`;
}

function defs() {
  return `
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#30271f"/>
      <stop offset="1" stop-color="#14110e"/>
    </linearGradient>
    <radialGradient id="lamp" cx="0.5" cy="0.28" r="0.62">
      <stop offset="0" stop-color="#e3a66c" stop-opacity="0.26"/>
      <stop offset="1" stop-color="#e3a66c" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="pageL" gradientUnits="userSpaceOnUse" x1="112" y1="0" x2="256" y2="0">
      <stop offset="0" stop-color="#faf4e9"/>
      <stop offset="0.72" stop-color="#f2e8d7"/>
      <stop offset="1" stop-color="#dccab0"/>
    </linearGradient>
    <linearGradient id="pageR" gradientUnits="userSpaceOnUse" x1="400" y1="0" x2="256" y2="0">
      <stop offset="0" stop-color="#faf4e9"/>
      <stop offset="0.72" stop-color="#f2e8d7"/>
      <stop offset="1" stop-color="#dccab0"/>
    </linearGradient>
    <linearGradient id="ribbon" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#e6a86b"/>
      <stop offset="1" stop-color="#bd6c2f"/>
    </linearGradient>
    <filter id="soft" x="-20%" y="-200%" width="140%" height="500%">
      <feGaussianBlur stdDeviation="9"/>
    </filter>
  </defs>`;
}

/**
 * any: rounded tile with transparent corners. maskable and apple: full-bleed
 * square (the platform applies its own mask), with the book inside the safe zone.
 */
function iconSvg(variant, size) {
  const fullBleed = variant === 'maskable' || variant === 'apple';
  const scale = { any: 1, favicon: 1.1, maskable: 0.8, apple: 0.86 }[variant];
  const detail = variant !== 'favicon';
  const sizeAttrs = size ? ` width="${size}" height="${size}"` : '';
  const radius = fullBleed ? 0 : 112;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"${sizeAttrs}>${defs()}
  <rect width="512" height="512" rx="${radius}" fill="url(#bg)"/>
  <rect width="512" height="512" rx="${radius}" fill="url(#lamp)"/>
  <g transform="translate(256 256) scale(${scale}) translate(-256 -270)">${book({ detail })}
  </g>
</svg>
`;
}

function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    '/opt/google/chrome/chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  ];
  return candidates.find((path) => path && existsSync(path));
}

writeFileSync(join(publicDir, 'icon.svg'), iconSvg('any'));
writeFileSync(join(publicDir, 'favicon.svg'), iconSvg('favicon'));

const executablePath = findBrowser();
const browser = await chromium.launch(executablePath ? { executablePath } : {});
try {
  const page = await browser.newPage();
  const outputs = [
    ['icon-192.png', 'any', 192],
    ['icon-512.png', 'any', 512],
    ['icon-maskable-512.png', 'maskable', 512],
    ['apple-touch-icon.png', 'apple', 180],
  ];
  for (const [file, variant, size] of outputs) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(
      `<!doctype html><html><body style="margin:0;background:transparent">${iconSvg(variant, size)}</body></html>`,
    );
    await page.screenshot({
      path: join(publicDir, file),
      omitBackground: variant === 'any',
      clip: { x: 0, y: 0, width: size, height: size },
    });
    console.log(file);
  }
} finally {
  await browser.close();
}
