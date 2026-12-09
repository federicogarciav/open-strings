import { expect, test, type Page } from '@playwright/test';
import { hiddenDots, lessonFile, playEndToEnd } from './unit-lesson';

// docs/PLAN.md C5: unit 5's first lesson and its checkpoint play end to end on the built app. The
// drop D lesson plays too: it is the first one asked in a tuning of its own.

const UNIT = 'content/units/05-power-chords';
const SEED = 7;

/** The dots each lesson's cards promise, card by card (a tab draws none). */
const DOTS: Record<string, number[]> = {
  '01-what-is-a-power-chord.mdx': [2, 2, 3, 3, 3],
  '02-root-6-and-5.mdx': [3, 3, 3, 2],
  '03-drop-d.mdx': [1, 3, 3, 3],
  '04-progressions.mdx': [2, 0, 2, 0],
  '05-checkpoint.mdx': [3],
};
const PATHS = Object.keys(DOTS).map((name) => `${UNIT}/${name}`);

const dots = (page: Page) => page.locator('[data-testid="fretboard-scroll"] [data-marker]');

test('every unit 5 card draws its dots', async ({ page }) => {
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

test('the card on finding the 5th draws it as a 5th', async ({ page }) => {
  const lesson = lessonFile(PATHS[0]!);
  await page.goto(`./#/lesson/${lesson.meta.id}?seed=${SEED}`);
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('heading', { name: 'Finding the 5th' })).toBeVisible();
  await expect(dots(page)).toHaveCount(2);
  for (const degree of ['1', '5']) {
    await expect(dots(page).and(page.locator(`[data-degree="${degree}"]`))).toHaveCount(1);
  }
});

test('every dot on a unit 5 card is in view without panning', async ({ page }) => {
  test.slow();
  expect(await hiddenDots(page, PATHS, SEED)).toEqual([]);
});

for (const name of ['01-what-is-a-power-chord.mdx', '03-drop-d.mdx', '05-checkpoint.mdx']) {
  test(`play ${name} end to end`, async ({ page }) => {
    // A dozen questions tapped through: under a full parallel run that can pass the default 30 s.
    test.slow();
    await playEndToEnd(page, `${UNIT}/${name}`, SEED);
  });
}
