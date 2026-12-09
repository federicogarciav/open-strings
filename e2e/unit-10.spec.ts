import { expect, test, type Page } from '@playwright/test';
import { hiddenDots, lessonFile, playEndToEnd } from './unit-lesson';

// docs/PLAN.md C10: unit 10's first lesson, the shape, mode and phrygian lessons and its checkpoint
// play end to end on the built app. The shape lessons draw the biggest boards of the unit.

const UNIT = 'content/units/10-minor-modes';
const SEED = 7;

/** The dots each lesson's cards promise, card by card (a row of degrees or a chord chart draws none). */
const DOTS: Record<string, number[]> = {
  '01-natural-minor.mdx': [0, 0, 0, 8],
  '02-relative-minor.mdx': [0, 0, 0, 0],
  '03-minor-shapes.mdx': [17, 17, 17, 0],
  '04-chords-in-minor.mdx': [0, 0, 0, 0],
  '05-harmonic-minor.mdx': [0, 0, 18, 0],
  '06-modes.mdx': [0, 0, 0, 0],
  '07-phrygian.mdx': [0, 2, 0, 17],
  '08-checkpoint.mdx': [0],
};
const PATHS = Object.keys(DOTS).map((name) => `${UNIT}/${name}`);

const dots = (page: Page) => page.locator('[data-testid="fretboard-scroll"] [data-marker]');

test('every unit 10 card draws its dots', async ({ page }) => {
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

test('each mode card picks out the one note that makes it a mode', async ({ page }) => {
  const lesson = lessonFile(`${UNIT}/06-modes.mdx`);
  await page.goto(`./#/lesson/${lesson.meta.id}?seed=${SEED}`);
  for (const [i, degree] of ['6', 'b2', 'b7', '#4'].entries()) {
    await expect(page.getByRole('progressbar', { name: `Card ${i + 1} of 4` })).toBeVisible();
    const picked = page.locator('[data-highlight]');
    await expect(picked).toHaveCount(1);
    await expect(picked.and(page.locator(`[data-degree="${degree}"]`))).toHaveCount(1);
    if (i < 3) await page.getByRole('button', { name: 'Next' }).click();
  }
});

test('the harmonic minor box has the raised 7th, and no b7', async ({ page }) => {
  const lesson = lessonFile(`${UNIT}/05-harmonic-minor.mdx`);
  await page.goto(`./#/lesson/${lesson.meta.id}?seed=${SEED}`);
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('heading', { name: 'On the neck' })).toBeVisible();
  await expect(dots(page).and(page.locator('[data-degree="7"]'))).not.toHaveCount(0);
  await expect(dots(page).and(page.locator('[data-degree="b7"]'))).toHaveCount(0);
});

test('every dot on a unit 10 card is in view without panning', async ({ page }) => {
  test.slow();
  expect(await hiddenDots(page, PATHS, SEED)).toEqual([]);
});

for (const name of [
  '01-natural-minor.mdx',
  '03-minor-shapes.mdx',
  '07-phrygian.mdx',
  '08-checkpoint.mdx',
]) {
  test(`play ${name} end to end`, async ({ page }) => {
    // A dozen questions tapped through: under a full parallel run that can pass the default 30 s.
    test.slow();
    await playEndToEnd(page, `${UNIT}/${name}`, SEED);
  });
}
