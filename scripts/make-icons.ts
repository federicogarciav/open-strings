// Draws the app icons and the share card (F16.6) into public/ from the design tokens:
// `npx tsx scripts/make-icons.ts`.
// A neck with the root marked. Everything sits inside the middle 80%, so one picture also works
// as the maskable icon.
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { parseTokens } from '../src/ui/tokens';

const t = parseTokens(readFileSync('src/ui/tokens.css', 'utf8'));

const strings = [0, 1, 2, 3, 4, 5]
  .map((i) => `<path d="M0 ${176 + i * 32}H512" stroke="${t.string}" stroke-width="${3 + i}"/>`)
  .join('');
const frets = [96, 416]
  .map((x) => `<path d="M${x} 148V364" stroke="${t.fret}" stroke-width="12"/>`)
  .join('');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="100%">
  <rect width="512" height="512" fill="${t.bg}"/>
  <path d="M0 148H512V364H0z" fill="${t.wood}"/>
  ${frets}${strings}
  <rect x="204" y="204" width="104" height="104" rx="14" fill="${t['degree-root']}" stroke="${t['on-primary']}" stroke-width="10"/>
</svg>`;

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size] of [
  ['icon-192', 192],
  ['icon-512', 512],
  ['apple-touch-icon', 180],
  ['icon-32', 32],
] as const) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<body style="margin:0">${svg}</body>`);
  await page.screenshot({ path: `public/${name}.png` });
}

// The share card: the neck across the middle, the name and what it does above it.
const caslon = readFileSync(
  'node_modules/@fontsource/libre-caslon-text/files/libre-caslon-text-latin-700-normal.woff2',
).toString('base64');
const neck = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 216" width="1200" height="216">
  <rect width="1200" height="216" fill="${t.wood}"/>
  ${[160, 420, 680, 940].map((x) => `<path d="M${x} 0V216" stroke="${t.fret}" stroke-width="10"/>`).join('')}
  ${[0, 1, 2, 3, 4, 5].map((i) => `<path d="M0 ${28 + i * 32}H1200" stroke="${t.string}" stroke-width="${3 + i}"/>`).join('')}
  <rect x="498" y="60" width="104" height="104" rx="14" fill="${t['degree-root']}" stroke="${t['on-primary']}" stroke-width="10"/>
</svg>`;
await page.setViewportSize({ width: 1200, height: 630 });
await page.setContent(`<style>
  @font-face { font-family: Caslon; src: url(data:font/woff2;base64,${caslon}); font-weight: 700; }
  body { margin: 0; width: 1200px; height: 630px; background: ${t.bg}; color: ${t.text};
    font-family: Caslon, Georgia, serif; display: flex; flex-direction: column; }
  h1 { margin: 88px 0 0 96px; font-size: 104px; line-height: 1; }
  p { margin: 24px 0 64px 100px; font: 500 36px system-ui, sans-serif; }
</style><h1>Open Strings</h1><p>Guitar theory and the fretboard, a lesson a day.</p>${neck}`);
// A string, so this Node script needs no DOM types: it runs in the page.
await page.evaluate('document.fonts.ready');
await page.screenshot({ path: 'public/og.png' });
await browser.close();
