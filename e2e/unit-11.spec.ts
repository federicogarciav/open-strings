import { expect, test, type Page } from '@playwright/test';
import { hiddenDots, lessonFile, playEndToEnd } from './unit-lesson';

// docs/PLAN.md C11: unit 11's chord lesson, both FACGCE lessons and its checkpoint play end to end
// on the built app. The FACGCE lessons are the first asked in that tuning.

const UNIT = 'content/units/11-rich-chords';
const SEED = 7;

/** The dots each lesson's cards promise, card by card (a chord chart or a row of degrees draws none). */
const DOTS: Record<string, number[]> = {
  '01-sus-chords.mdx': [0, 0, 0, 0],
  '02-sevenths.mdx': [0, 0, 0, 0],
  '03-add9.mdx': [0, 0, 0, 0],
  '04-facgce.mdx': [6, 0, 6, 6],
  '05-facgce-shapes.mdx': [3, 3, 12, 4],
  '06-checkpoint.mdx': [0],
};
const PATHS = Object.keys(DOTS).map((name) => `${UNIT}/${name}`);

const dots = (page: Page) => page.locator('[data-testid="fretboard-scroll"] [data-marker]');

test('every unit 11 card draws its dots', async ({ page }) => {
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

test('the chord cards draw the dots of their chord', async ({ page }) => {
  const lesson = lessonFile(`${UNIT}/03-add9.mdx`);
  await page.goto(`./#/lesson/${lesson.meta.id}?seed=${SEED}`);
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('heading', { name: 'Aadd9' })).toBeVisible();
  // Aadd9 is x02420: three fingers, and the open strings are drawn without a dot.
  await expect(page.locator('[data-chord-dot]')).toHaveCount(3);
});

test('the FACGCE lesson starts its tuning toggle in FACGCE and can switch to standard', async ({
  page,
}) => {
  const lesson = lessonFile(`${UNIT}/04-facgce.mdx`);
  await page.goto(`./#/lesson/${lesson.meta.id}?seed=${SEED}`);
  const group = page.getByRole('group', { name: 'Tuning' });
  await expect(group.getByRole('button', { name: 'FACGCE' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await group.getByRole('button', { name: 'Standard' }).click();
  await expect(group.getByRole('button', { name: 'Standard' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('every dot on a unit 11 card is in view without panning', async ({ page }) => {
  test.slow();
  expect(await hiddenDots(page, PATHS, SEED)).toEqual([]);
});

for (const name of [
  '01-sus-chords.mdx',
  '04-facgce.mdx',
  '05-facgce-shapes.mdx',
  '06-checkpoint.mdx',
]) {
  test(`play ${name} end to end`, async ({ page }) => {
    // A dozen questions tapped through: under a full parallel run that can pass the default 30 s.
    test.slow();
    await playEndToEnd(page, `${UNIT}/${name}`, SEED);
  });
}
