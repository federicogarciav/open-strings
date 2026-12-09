import { expect, test, type Page } from '@playwright/test';
import { lessonFile, playEndToEnd } from './unit-lesson';

// docs/PLAN.md C3: unit 3's first lesson and its checkpoint play end to end on the built app.

const UNIT = 'content/units/03-whole-neck';
const SEED = 7;

/** The dots each lesson's cards promise, card by card. */
const DOTS: Record<string, number[]> = {
  '01-octave-shapes.mdx': [2, 2, 2, 2],
  '02-b-string-shift.mdx': [2, 2, 2, 3],
  '03-d-g-strings.mdx': [4, 4, 2, 8],
  '04-b-high-e.mdx': [4, 2, 2, 4],
  '05-one-note.mdx': [3, 3, 2, 3],
  '06-checkpoint.mdx': [3],
};

/** The card's boards: how many dots they draw, and which sit outside the part in view. */
const dotsOnCard = (page: Page) =>
  page.evaluate(() => {
    // Runs in the page; e2e is typed for Node, so the DOM shapes it reads are declared here.
    type Rect = { left: number; right: number };
    type El = {
      getBoundingClientRect(): Rect;
      querySelectorAll(selector: string): Iterable<El>;
      dataset: Record<string, string | undefined>;
    };
    const doc = (globalThis as unknown as { document: Pick<El, 'querySelectorAll'> }).document;
    let total = 0;
    const hidden = [...doc.querySelectorAll('[data-testid="fretboard-scroll"]')].flatMap(
      (scroller) => {
        const view = scroller.getBoundingClientRect();
        const dots = [...scroller.querySelectorAll('[data-marker]')];
        total += dots.length;
        return dots
          .filter((m) => {
            const r = m.getBoundingClientRect();
            return r.left < view.left - 1 || r.right > view.right + 1;
          })
          .map((m) => `string ${m.dataset.stringPos}, fret ${m.dataset.fretPos}`);
      },
    );
    return { total, hidden };
  });

test('every unit 3 card draws its dots, all in view without panning', async ({ page }) => {
  test.slow();
  const problems: string[] = [];
  for (const [name, expected] of Object.entries(DOTS)) {
    const lesson = lessonFile(`${UNIT}/${name}`);
    expect(lesson.cards, name).toBe(expected.length);
    await page.goto(`./#/lesson/${lesson.meta.id}?seed=${SEED}`);
    for (let card = 1; card <= lesson.cards; card++) {
      await expect(
        page.getByRole('progressbar', { name: `Card ${card} of ${lesson.cards}` }),
      ).toBeVisible();
      const { total, hidden } = await dotsOnCard(page);
      if (total !== expected[card - 1]) {
        problems.push(`${name} card ${card}: ${total} dots, expected ${expected[card - 1]}`);
      }
      for (const spot of hidden) problems.push(`${name} card ${card}: ${spot} is out of view`);
      if (card < lesson.cards) await page.getByRole('button', { name: 'Next' }).click();
    }
  }
  expect(problems).toEqual([]);
});

for (const name of ['01-octave-shapes.mdx', '06-checkpoint.mdx']) {
  test(`play ${name} end to end`, async ({ page }) => {
    // A dozen questions tapped through: under a full parallel run that can pass the default 30 s.
    test.slow();
    await playEndToEnd(page, `${UNIT}/${name}`, SEED);
  });
}
