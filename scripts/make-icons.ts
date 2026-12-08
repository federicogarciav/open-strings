// Draws the app icons into public/ from the design tokens: `npx tsx scripts/make-icons.ts`.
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
] as const) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<body style="margin:0">${svg}</body>`);
  await page.screenshot({ path: `public/${name}.png` });
}
await browser.close();
