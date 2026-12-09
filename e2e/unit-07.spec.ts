import { expect, test, type Page } from '@playwright/test';
import { hiddenDots, lessonFile, playEndToEnd } from './unit-lesson';

// docs/PLAN.md C7: unit 7's first lesson, the riff lesson and its checkpoint play end to end on
// the built app.

const UNIT = 'content/units/07-keys';
const SEED = 7;

/** The dots each lesson's cards promise, card by card (a circle, tab or note row draws none). */
const DOTS: Record<string, number[]> = {
  '01-what-is-a-key.mdx': [0, 0, 4, 0],
  '02-circle-of-fifths.mdx': [0, 0, 0, 4],
  '03-flat-side.mdx': [0, 0, 4, 0],
  '04-guitar-keys.mdx': [6, 6, 5, 4],
  '05-find-the-key.mdx': [0, 0, 0, 0],
  '06-checkpoint.mdx': [0],
};
const PATHS = Object.keys(DOTS).map((name) => `${UNIT}/${name}`);

const dots = (page: Page) => page.locator('[data-testid="fretboard-scroll"] [data-marker]');

test('every unit 7 card draws its dots', async ({ page }) => {
  test.slow();
  for (const [name, expected] of Object.entries(DOTS)) {
    const lesson = lessonFile(`${UNIT}/${name}`);
    expect(lesson.cards, name).toBe(expected.length);
    await page.goto(`./#/lesson/${lesson.meta.id}?seed=${SEED}`);
    for (let card = 1; card <= lesson.cards; card++) {
      await expect(
        page.getByRole('progressbar', { name: `Card ${card} of ${lesson.cards}` }),
      ).toBeVisible();
      await expect(dots(page), `${name} card ${card}`).toHaveCount(expected[card - 1]!);
      if (card < lesson.cards) await page.getByRole('button', { name: 'Next' }).click();
    }
  }
});

test('the open-string card for G major marks the root as the root', async ({ page }) => {
  const lesson = lessonFile(`${UNIT}/04-guitar-keys.mdx`);
  await page.goto(`./#/lesson/${lesson.meta.id}?seed=${SEED}`);
  await expect(dots(page).and(page.locator('[data-degree="1"]'))).toHaveCount(1);
});

test('every dot on a unit 7 card is in view without panning', async ({ page }) => {
  test.slow();
  expect(await hiddenDots(page, PATHS, SEED)).toEqual([]);
});

for (const name of ['01-what-is-a-key.mdx', '05-find-the-key.mdx', '06-checkpoint.mdx']) {
  test(`play ${name} end to end`, async ({ page }) => {
    // A dozen questions tapped through: under a full parallel run that can pass the default 30 s.
    test.slow();
    await playEndToEnd(page, `${UNIT}/${name}`, SEED);
  });
}
