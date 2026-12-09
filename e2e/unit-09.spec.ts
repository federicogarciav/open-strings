import { expect, test, type Page } from '@playwright/test';
import { hiddenDots, lessonFile, playEndToEnd } from './unit-lesson';

// docs/PLAN.md C9: unit 9's first lesson, the box and blues lessons and its checkpoint play end to
// end on the built app. The box lessons and the blues lesson draw the biggest boards of the unit.

const UNIT = 'content/units/09-pentatonics';
const SEED = 7;

/** The dots each lesson's cards promise, card by card (a row of degrees draws none). */
const DOTS: Record<string, number[]> = {
  '01-minor-pentatonic.mdx': [0, 0, 0, 6],
  '02-box-1.mdx': [12, 3, 12, 12],
  '03-boxes-2-3.mdx': [12, 12, 0, 12],
  '04-boxes-4-5.mdx': [12, 12, 12, 0],
  '05-major-pentatonic.mdx': [0, 0, 12, 12, 3],
  '06-blues-note.mdx': [0, 0, 15, 15],
  '07-checkpoint.mdx': [0],
};
const PATHS = Object.keys(DOTS).map((name) => `${UNIT}/${name}`);

const dots = (page: Page) => page.locator('[data-testid="fretboard-scroll"] [data-marker]');

test('every unit 9 card draws its dots', async ({ page }) => {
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

test('the card on the blue note picks out the 4, b5 and 5', async ({ page }) => {
  const lesson = lessonFile(`${UNIT}/06-blues-note.mdx`);
  await page.goto(`./#/lesson/${lesson.meta.id}?seed=${SEED}`);
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('heading', { name: 'The blue note' })).toBeVisible();
  const picked = page.locator('[data-highlight]');
  await expect(picked).toHaveCount(3);
  for (const degree of ['4', 'b5', '5']) {
    await expect(picked.and(page.locator(`[data-degree="${degree}"]`))).toHaveCount(1);
  }
});

test('the blues box shows the blue note on three strings', async ({ page }) => {
  const lesson = lessonFile(`${UNIT}/06-blues-note.mdx`);
  await page.goto(`./#/lesson/${lesson.meta.id}?seed=${SEED}`);
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('heading', { name: 'Box 1 plus one' })).toBeVisible();
  await expect(dots(page).and(page.locator('[data-degree="b5"]'))).toHaveCount(3);
});

test('every dot on a unit 9 card is in view without panning', async ({ page }) => {
  test.slow();
  expect(await hiddenDots(page, PATHS, SEED)).toEqual([]);
});

for (const name of [
  '01-minor-pentatonic.mdx',
  '02-box-1.mdx',
  '06-blues-note.mdx',
  '07-checkpoint.mdx',
]) {
  test(`play ${name} end to end`, async ({ page }) => {
    // A dozen questions tapped through: under a full parallel run that can pass the default 30 s.
    test.slow();
    await playEndToEnd(page, `${UNIT}/${name}`, SEED);
  });
}
