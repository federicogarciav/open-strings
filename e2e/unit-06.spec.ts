import { expect, test, type Page } from '@playwright/test';
import { hiddenDots, lessonFile, playEndToEnd } from './unit-lesson';

// docs/PLAN.md C6: unit 6's first lesson and its checkpoint play end to end on the built app. The
// two shape lessons play too: they draw the biggest boards of the unit.

const UNIT = 'content/units/06-major-scale';
const SEED = 7;

/** The dots each lesson's cards promise, card by card (a step pattern or note row draws none). */
const DOTS: Record<string, number[]> = {
  '01-the-formula.mdx': [0, 4, 0, 0],
  '02-c-major.mdx': [0, 0, 8, 0],
  '03-scale-degrees.mdx': [0, 0, 0, 3],
  '04-sharp-keys.mdx': [0, 0, 0, 4],
  '05-flat-keys.mdx': [0, 0, 0, 4],
  '06-one-string.mdx': [0, 4, 4, 4],
  '07-shape-root-6.mdx': [17, 17, 17],
  '08-shape-root-5.mdx': [16, 16, 16],
  '09-checkpoint.mdx': [0],
};
const PATHS = Object.keys(DOTS).map((name) => `${UNIT}/${name}`);

const dots = (page: Page) => page.locator('[data-testid="fretboard-scroll"] [data-marker]');

test('every unit 6 card draws its dots', async ({ page }) => {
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

test('the card on the root, 3rd and 5th picks out exactly those three', async ({ page }) => {
  const lesson = lessonFile(`${UNIT}/03-scale-degrees.mdx`);
  await page.goto(`./#/lesson/${lesson.meta.id}?seed=${SEED}`);
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('heading', { name: 'Three that matter most' })).toBeVisible();
  const picked = page.locator('[data-highlight]');
  await expect(picked).toHaveCount(3);
  for (const degree of ['1', '3', '5']) {
    await expect(picked.and(page.locator(`[data-degree="${degree}"]`))).toHaveCount(1);
  }
});

test('every dot on a unit 6 card is in view without panning', async ({ page }) => {
  test.slow();
  expect(await hiddenDots(page, PATHS, SEED)).toEqual([]);
});

for (const name of [
  '01-the-formula.mdx',
  '07-shape-root-6.mdx',
  '08-shape-root-5.mdx',
  '09-checkpoint.mdx',
]) {
  test(`play ${name} end to end`, async ({ page }) => {
    // A dozen questions tapped through: under a full parallel run that can pass the default 30 s.
    test.slow();
    await playEndToEnd(page, `${UNIT}/${name}`, SEED);
  });
}
