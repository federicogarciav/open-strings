import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { TUNINGS, midi, midiAt, parseNote } from '../src/theory';
import { hiddenDots, playEndToEnd } from './unit-lesson';

// docs/PLAN.md C4: unit 4's first lesson and its checkpoint play end to end on the built app.

const UNIT = 'content/units/04-intervals';
const SEED = 7;

const LESSONS = [
  '01-whole-half-steps.mdx',
  '02-naming-intervals.mdx',
  '03-perfect-fifth.mdx',
  '04-perfect-fourth.mdx',
  '05-thirds.mdx',
  '06-across-strings.mdx',
  '07-checkpoint.mdx',
];
const PATHS = LESSONS.map((name) => `${UNIT}/${name}`);

/** The dots each card with a board draws in standard tuning, as "string:fret", by card title. */
const DOTS: Record<string, string> = {
  'Half step': '6:5 6:6',
  'Whole step': '6:5 6:7',
  'One short step': '6:5 6:7 6:8',
  'Distance between notes': '6:5 6:8',
  'The power chord interval': '5:7 6:5',
  'Root on the A string': '4:5 5:3',
  'Root on the D string': '3:7 4:5',
  'Chug it': '5:2 6:0',
  'Same fret, next string': '5:5 6:5',
  'Flip a 5th': '4:7 5:7 6:5',
  'Major 3rd': '5:4 6:5',
  'Minor 3rd': '5:3 6:5',
  'Side by side': '4:1 4:2 5:3',
  'One odd pair': '2:0 3:4',
  'The 5th shifts': '2:10 3:7',
  'So does the 4th': '2:8 3:7',
  '3rds across the B string': '2:4 2:5 3:5',
  'Skipping a string': '2:10 4:7',
};

/** The text, buttons and dots of the card on screen that reach under the pinned Next button. */
const underTheBar = (page: Page) =>
  page.evaluate(() => {
    // Runs in the page; e2e is typed for Node, so the DOM shapes it reads are declared here.
    type El = {
      getBoundingClientRect(): { top: number; bottom: number };
      querySelector(selector: string): El | null;
      querySelectorAll(selector: string): Iterable<El>;
      contains(other: El): boolean;
      lastElementChild: El | null;
      textContent: string | null;
      nodeName: string;
    };
    const doc = (globalThis as unknown as { document: Pick<El, 'querySelector'> }).document;
    const card = doc.querySelector('[data-testid="lesson-card"]')!;
    const bar = card.lastElementChild!;
    const top = bar.getBoundingClientRect().top;
    const title = card.querySelector('h2')!.textContent;
    return [...card.querySelectorAll('p, button, [data-testid="fretboard"], [data-marker]')]
      .filter((e) => !bar.contains(e) && e.getBoundingClientRect().bottom > top + 1)
      .map((e) => `${title}: ${e.nodeName} ${e.textContent}`);
  });

/** Each board on the card as its dots, "string:fret". */
const boards = (page: Page) =>
  page.evaluate(() => {
    type El = {
      querySelectorAll(selector: string): Iterable<El>;
      dataset: Record<string, string | undefined>;
    };
    const doc = (globalThis as unknown as { document: El }).document;
    return [...doc.querySelectorAll('[data-testid="lesson-card"] [data-testid="fretboard"]')].map(
      (board) =>
        [...board.querySelectorAll('[data-marker]')]
          .map((m) => `${m.dataset.stringPos}:${m.dataset.fretPos}`)
          .sort()
          .join(' '),
    );
  });

test('on a portrait phone, a unit 4 card shows everything above the Next button', async ({
  page,
}) => {
  test.slow();
  await page.setViewportSize({ width: 390, height: 844 });
  const covered: string[] = [];
  await hiddenDots(page, PATHS, SEED, async () => {
    await expect(page.getByTestId('lesson-card').getByRole('heading', { level: 2 })).toBeVisible();
    covered.push(...(await underTheBar(page)));
  });
  expect(covered).toEqual([]);
});

test('every unit 4 card draws its dots, all in view without panning', async ({ page }) => {
  test.slow();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const drawn: Record<string, string> = {};
  const hidden = await hiddenDots(page, PATHS, SEED, async () => {
    // Every card has its picture drawn: a board, an interval table or a step pattern.
    await expect(
      page.locator('[data-testid="fretboard"] [data-marker], table, [data-step]').first(),
    ).toBeVisible();
    const title = await page.getByTestId('lesson-card').getByRole('heading').textContent();
    const onCard = await boards(page);
    expect(onCard.length, title!).toBeLessThanOrEqual(1);
    if (onCard[0] !== undefined) drawn[title!] = onCard[0];
  });
  expect(drawn).toEqual(DOTS);
  expect(hidden).toEqual([]);
  expect(errors).toEqual([]);
});

// The Play buttons' notes are typed by hand, so they are held to the board beside them.
test('every unit 4 Play button sounds notes its card shows', () => {
  let played = 0;
  for (const path of PATHS) {
    for (const card of readFileSync(path, 'utf8').split('<Card title="').slice(1)) {
      const title = card.slice(0, card.indexOf('"'));
      const shown = (DOTS[title]?.split(' ') ?? []).map((dot) => {
        const [string, fret] = dot.split(':').map(Number);
        return midiAt(TUNINGS.standard, { string: string!, fret: fret! });
      });
      for (const [, list] of card.matchAll(/<PlayButton notes=\{\[([^\]]*)\]\}/g)) {
        for (const [, note] of list!.matchAll(/'([^']+)'/g)) {
          played++;
          expect(shown, `${title}: ${note}`).toContain(midi(parseNote(note!)));
        }
      }
    }
  }
  expect(played).toBeGreaterThan(0);
});

for (const name of ['01-whole-half-steps.mdx', '07-checkpoint.mdx']) {
  test(`play ${name} end to end`, async ({ page }) => {
    // A dozen questions tapped through: under a full parallel run that can pass the default 30 s.
    test.slow();
    await playEndToEnd(page, `${UNIT}/${name}`, SEED);
  });
}
