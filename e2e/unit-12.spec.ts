import { expect, test, type Page } from '@playwright/test';
import { hiddenDots, lessonFile, playEndToEnd } from './unit-lesson';

// docs/PLAN.md C12: unit 12's first lesson, the riff lesson and the capstone play end to end on the
// built app. The capstone is the longest quiz of the course, 15 questions.

const UNIT = 'content/units/12-composing';
const SEED = 7;

/** The dots each lesson's cards promise, card by card (a row of degrees, a tab or a chord chart draws none). */
const DOTS: Record<string, number[]> = {
  '01-build-progression.mdx': [0, 0, 0, 0],
  '02-borrowed-chords.mdx': [0, 0, 0, 3],
  '03-riff-from-scale.mdx': [12, 0, 0, 0],
  '04-chord-tones.mdx': [0, 11, 10, 0],
  '05-capstone.mdx': [0, 0, 12, 11, 0],
};
const PATHS = Object.keys(DOTS).map((name) => `${UNIT}/${name}`);

const dots = (page: Page) => page.locator('[data-testid="fretboard-scroll"] [data-marker]');

test('every unit 12 card draws its dots', async ({ page }) => {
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

test('the borrowed chord card picks out the b6 and b7', async ({ page }) => {
  const lesson = lessonFile(`${UNIT}/02-borrowed-chords.mdx`);
  await page.goto(`./#/lesson/${lesson.meta.id}?seed=${SEED}`);
  const picked = page.locator('[data-highlight]');
  await expect(picked).toHaveCount(2);
  for (const degree of ['b6', 'b7']) {
    await expect(picked.and(page.locator(`[data-degree="${degree}"]`))).toHaveCount(1);
  }
});

test('every dot on a unit 12 card is in view without panning', async ({ page }) => {
  test.slow();
  expect(await hiddenDots(page, PATHS, SEED)).toEqual([]);
});

for (const name of ['01-build-progression.mdx', '03-riff-from-scale.mdx', '05-capstone.mdx']) {
  test(`play ${name} end to end`, async ({ page }) => {
    // A dozen questions tapped through: under a full parallel run that can pass the default 30 s.
    test.slow();
    await playEndToEnd(page, `${UNIT}/${name}`, SEED);
  });
}
