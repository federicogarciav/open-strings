import { readdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { playEndToEnd } from './unit-lesson';

// docs/PLAN.md F15.1: once the service worker is in control, nothing needs the network.

/** Waits until the worker has installed (precache filled) and is serving this page. */
const swControls = (page: Page) =>
  page.waitForFunction(
    () =>
      !!(globalThis as unknown as { navigator: { serviceWorker: { controller: unknown } } })
        .navigator.serviceWorker.controller,
  );

test('every tab, a lesson and audio work offline', async ({ page, context }) => {
  test.slow();
  await page.goto('./');
  await swControls(page);
  await context.setOffline(true);
  await page.reload();

  const nav = page.getByRole('navigation', { name: 'Main' });
  for (const name of ['Learn', 'Practice', 'Jam', 'Profile']) {
    await nav.getByRole('link', { name }).click();
    // Exact, or the "Jam didn't load" fallback would pass for Jam.
    await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
    if (name === 'Jam') await expect(page.getByTestId('fretboard')).toBeVisible();
  }

  await playEndToEnd(page, 'content/units/01-alphabet/01-seven-letters.mdx', 7);

  // Clean sound: ready only once all the samples are fetched and decoded.
  await page.goto('./#/dev/audio');
  await page.getByRole('group', { name: 'Standard' }).getByRole('button', { name: 'E2' }).click();
  await expect(page.getByTestId('audio-status')).toHaveText('Audio: running. Sound: ready.');

  // Every sound the app ships, overdrive included (samples.test.ts ties these to what it asks for).
  const urls = ['guitar-electric', 'overdriven-guitar'].flatMap((dir) =>
    readdirSync(`public/samples/${dir}`).map((file) => `/open-strings/samples/${dir}/${file}`),
  );
  expect(urls).toHaveLength(18);
  const failed = await page.evaluate(async (list) => {
    const bad: string[] = [];
    for (const url of list) {
      const ok = await fetch(url).then(
        (r) => r.ok,
        () => false,
      );
      if (!ok) bad.push(url);
    }
    return bad;
  }, urls);
  expect(failed).toEqual([]);
});
