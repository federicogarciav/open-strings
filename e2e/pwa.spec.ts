import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { parseTokens } from '../src/ui/tokens';

// docs/PLAN.md F15.1: what a phone needs to install the app. Runs in the offline project, the one
// that allows service workers.

const { bg } = parseTokens(readFileSync('src/ui/tokens.css', 'utf8'));

type Icon = { src: string; sizes: string; type: string; purpose?: string };

test('the manifest is linked and valid', async ({ page, request }) => {
  await page.goto('./');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href).toBe('/open-strings/manifest.webmanifest');
  const manifest = (await (await request.get(href!)).json()) as Record<string, unknown>;

  expect(manifest).toMatchObject({
    name: 'Open Strings',
    short_name: 'Open Strings',
    display: 'standalone',
    orientation: 'any',
    start_url: '/open-strings/',
    scope: '/open-strings/',
    theme_color: bg,
    background_color: bg,
  });
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', bg!);

  const icons = manifest.icons as Icon[];
  const listed = icons.map((i) => `${i.sizes} ${i.purpose ?? 'any'}`);
  expect(listed).toEqual(
    expect.arrayContaining(['192x192 any', '512x512 any', '512x512 maskable']),
  );
  const apple = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
  for (const { src, sizes } of [...icons, { src: apple!, sizes: '180x180' }]) {
    const response = await request.get(new URL(src, page.url()).href);
    expect(response.headers()['content-type']).toBe('image/png');
    // A PNG's width and height sit at bytes 16 and 20.
    const png = await response.body();
    expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(sizes);
  }
});

test('the service worker registers for the app scope', async ({ page }) => {
  await page.goto('./');
  const scope = await page.evaluate(async () => {
    const { navigator: nav } = globalThis as unknown as {
      navigator: { serviceWorker: { ready: Promise<{ scope: string }> } };
    };
    return (await nav.serviceWorker.ready).scope;
  });
  expect(new URL(scope).pathname).toBe('/open-strings/');
});

test("keeps the browser's install prompt for Profile", async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1, name: 'Learn' })).toBeVisible();
  await page.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    (globalThis as unknown as { dispatchEvent(e: Event): void }).dispatchEvent(
      Object.assign(event, { prompt: () => Promise.resolve() }),
    );
  });

  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Profile' })
    .click();

  await expect(page.getByRole('button', { name: 'Install app' })).toBeVisible();
});

test('the build ships the library licenses', async ({ request }) => {
  // The body, not just the status: preview answers a missing path with index.html.
  const text = await (await request.get('licenses.txt')).text();
  expect(text).toContain('# Licenses');
  expect(text).toContain('## react - ');
});
