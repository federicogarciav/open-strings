import { expect, test, type Page } from '@playwright/test';
import { createPractice, findDrill, practiceReducer } from '../src/engine';
import { TUNINGS } from '../src/theory';
import { respond } from './lesson-play';
import { UNIT_1_TO_5, seedCompleted } from './progress';
import { playEndToEnd } from './unit-lesson';

// docs/PLAN.md F15.3: the whole app in one pass, on every device project.

const SEED = 11;

test('open, one lesson, 3 practice questions, Jam', async ({ page }) => {
  test.slow();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Lesson 1.1 is left to play; with it, level 1 of the note drills opens.
  await seedCompleted(page, UNIT_1_TO_5.slice(1));
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1, name: 'Learn' })).toBeVisible();

  await playEndToEnd(page, 'content/units/01-alphabet/01-seven-letters.mdx', SEED);

  await page.goto(`./#/practice/nameNote/1?length=endless&seed=${SEED}`);
  let run = createPractice({
    level: findDrill('nameNote')!.levels[0]!,
    tuning: TUNINGS.standard,
    seed: SEED,
    length: 'endless',
    startedAt: 0,
  });
  for (let i = 0; i < 3; i++) {
    await respond(page, run.question, true);
    await page.getByRole('button', { name: 'Check' }).click();
    await expect(page.getByTestId('feedback')).toHaveAttribute('data-result', 'correct');
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByTestId('feedback')).toHaveCount(0);
    run = practiceReducer(run, { type: 'answer', correct: true, ms: 0, at: 0 });
    run = practiceReducer(run, { type: 'continue', at: 0 });
  }

  await page.getByRole('button', { name: 'End practice' }).click();
  await page.goto('./#/jam');
  await expect(page.getByTestId('fretboard')).toBeVisible();
  await page.getByRole('button', { name: 'String 6, fret 0' }).click();
  expect(errors).toEqual([]);
});

/** The names of the built scripts the page has asked for, without their hashes. */
function scripts(page: Page) {
  const seen: string[] = [];
  page.on('request', (r) => {
    const name = /\/assets\/(.+)-[\w-]{8}\.js$/.exec(r.url())?.[1];
    if (name) seen.push(name);
  });
  return seen;
}

test('Jam loads when its tab opens and Tone on the first sound', async ({ page }) => {
  const seen = scripts(page);
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1, name: 'Learn' })).toBeVisible();
  // `esm` is Tone's chunk, named after the folder it ships from.
  expect(seen).not.toContain('JamScreen');
  expect(seen).not.toContain('esm');

  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Jam' }).click();
  await expect(page.getByTestId('fretboard')).toBeVisible();
  expect(seen).toContain('JamScreen');
  expect(seen).not.toContain('esm');

  // Playwright's WebKit on Windows has no Web Audio, so there Tone is never asked for.
  const webAudio = await page.evaluate(() => 'AudioContext' in globalThis);
  await page.getByRole('button', { name: 'String 6, fret 0' }).click();
  if (webAudio) await expect.poll(() => seen).toContain('esm');
});
