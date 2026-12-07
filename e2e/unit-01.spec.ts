import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { readLessonFile } from './lesson-file';
import { LessonMirror, answer, throughCards } from './lesson-play';

// docs/PLAN.md C1: unit 1's first lesson and its checkpoint play end to end on the built app.

const UNIT = 'content/units/01-alphabet';
const SEED = 7;

/** A lesson file's frontmatter, its card count and its first card's title. */
function lessonFile(name: string) {
  const path = `${UNIT}/${name}`;
  const text = readFileSync(path, 'utf8');
  const titles = [...text.matchAll(/<Card title="([^"]+)">/g)].map((m) => m[1]!);
  return { meta: readLessonFile(path), cards: titles.length, firstCard: titles[0]! };
}

const completed = (page: Page) =>
  page.evaluate(
    () =>
      (
        JSON.parse(localStorage.getItem('os:v1:progress') ?? 'null') as {
          completedLessons: Record<string, unknown>;
        } | null
      )?.completedLessons ?? {},
  );

const LESSONS = [
  '01-seven-letters.mdx',
  '02-half-steps.mdx',
  '03-sharps-flats.mdx',
  '04-open-strings.mdx',
  '05-one-fret.mdx',
  '06-checkpoint.mdx',
];

/** Markers on the card's boards that sit outside the part of the board in view. */
const markersOutOfView = (page: Page) =>
  page.evaluate(() => {
    // Runs in the page; e2e is typed for Node, so the DOM shapes it reads are declared here.
    type Rect = { left: number; right: number };
    type El = {
      getBoundingClientRect(): Rect;
      querySelectorAll(selector: string): Iterable<El>;
      dataset: Record<string, string | undefined>;
    };
    const doc = (globalThis as unknown as { document: Pick<El, 'querySelectorAll'> }).document;
    return [...doc.querySelectorAll('[data-testid="fretboard-scroll"]')].flatMap((scroller) => {
      const view = scroller.getBoundingClientRect();
      return [...scroller.querySelectorAll('[data-marker]')]
        .filter((m) => {
          const r = m.getBoundingClientRect();
          return r.left < view.left - 1 || r.right > view.right + 1;
        })
        .map((m) => `string ${m.dataset.stringPos}, fret ${m.dataset.fretPos}`);
    });
  });

test('every dot on a unit 1 card is in view without panning', async ({ page }) => {
  test.slow();
  const hidden: string[] = [];
  for (const name of LESSONS) {
    const lesson = lessonFile(name);
    await page.goto(`./#/lesson/${lesson.meta.id}?seed=${SEED}`);
    for (let card = 1; card <= lesson.cards; card++) {
      await expect(
        page.getByText(`Card ${card} of ${lesson.cards}`, { exact: false }),
      ).toBeVisible();
      for (const spot of await markersOutOfView(page)) hidden.push(`${name} card ${card}: ${spot}`);
      if (card < lesson.cards) await page.getByRole('button', { name: 'Next' }).click();
    }
  }
  expect(hidden).toEqual([]);
});

for (const name of ['01-seven-letters.mdx', '06-checkpoint.mdx']) {
  test(`play ${name} end to end`, async ({ page }) => {
    // A dozen questions tapped through: under a full parallel run that can pass the default 30 s.
    test.slow();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const lesson = lessonFile(name);
    expect(lesson.cards).toBeGreaterThan(0);
    const m = new LessonMirror(lesson.meta.quiz, { seed: SEED, cardCount: lesson.cards });

    await page.goto(`./#/lesson/${lesson.meta.id}?seed=${SEED}`);
    await expect(
      page.getByRole('heading', { level: 2, name: lesson.firstCard, exact: true }),
    ).toBeVisible();
    await throughCards(page, m, lesson.cards);
    while (m.s.phase === 'quiz') await answer(page, m, true);
    expect(m.s.phase).toBe('results');

    await expect(page.getByRole('heading', { level: 2, name: 'Lesson complete' })).toBeVisible();
    await expect(page.getByTestId('result-accuracy')).toHaveText('100%');
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page).toHaveURL(/#\/learn$/);
    await expect.poll(() => completed(page)).toHaveProperty(lesson.meta.id);
    expect(errors).toEqual([]);
  });
}
