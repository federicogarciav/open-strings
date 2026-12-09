import { expect, test, type Page } from '@playwright/test';
import { hiddenDots, lessonFile, playEndToEnd } from './unit-lesson';

// docs/PLAN.md C8: unit 8's first lesson, the triad lesson and its checkpoint play end to end on
// the built app. The triad lesson is the first one to ask a triad on the top strings.

const UNIT = 'content/units/08-chords';
const SEED = 7;

/** The dots each lesson's cards promise, card by card (a chord chart or note row draws none). */
const DOTS: Record<string, number[]> = {
  '01-triads.mdx': [0, 0, 0, 3],
  '02-major-minor-dim.mdx': [0, 0, 0],
  '03-chords-in-a-key.mdx': [0, 0, 0, 0],
  '04-roman-numerals.mdx': [0, 0, 0, 0],
  '05-pop-punk.mdx': [0, 0, 0, 0],
  '06-i-iv-v.mdx': [3, 3, 3, 0],
  '07-triads-up-top.mdx': [0, 0, 0, 0],
  '08-checkpoint.mdx': [0],
};
const PATHS = Object.keys(DOTS).map((name) => `${UNIT}/${name}`);

const dots = (page: Page) => page.locator('[data-testid="fretboard-scroll"] [data-marker]');

test('every unit 8 card draws its dots', async ({ page }) => {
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

test('the first card on triads picks out the root, 3rd and 5th', async ({ page }) => {
  const lesson = lessonFile(`${UNIT}/01-triads.mdx`);
  await page.goto(`./#/lesson/${lesson.meta.id}?seed=${SEED}`);
  const picked = page.locator('[data-highlight]');
  await expect(picked).toHaveCount(3);
  for (const degree of ['1', '3', '5']) {
    await expect(picked.and(page.locator(`[data-degree="${degree}"]`))).toHaveCount(1);
  }
});

test('every dot on a unit 8 card is in view without panning', async ({ page }) => {
  test.slow();
  expect(await hiddenDots(page, PATHS, SEED)).toEqual([]);
});

for (const name of ['01-triads.mdx', '07-triads-up-top.mdx', '08-checkpoint.mdx']) {
  test(`play ${name} end to end`, async ({ page }) => {
    // A dozen questions tapped through: under a full parallel run that can pass the default 30 s.
    test.slow();
    await playEndToEnd(page, `${UNIT}/${name}`, SEED);
  });
}
