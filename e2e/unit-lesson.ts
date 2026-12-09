import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import { readLessonFile } from './lesson-file';
import { LessonMirror, answer, throughCards } from './lesson-play';

// What the content units' specs share (docs/PLAN.md section 13): every card's dots are on screen,
// and a lesson plays from its first card back to the Learn path.

/** A lesson file's frontmatter, its card count and its first card's title. */
export function lessonFile(path: string) {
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

/**
 * Turns every card of every lesson file and lists the dots a player would have to pan to.
 * `onCard` runs on each card, for what else a unit wants to see there.
 */
export async function hiddenDots(
  page: Page,
  paths: readonly string[],
  seed: number,
  onCard?: () => Promise<void>,
) {
  const hidden: string[] = [];
  for (const path of paths) {
    const lesson = lessonFile(path);
    await page.goto(`./#/lesson/${lesson.meta.id}?seed=${seed}`);
    for (let card = 1; card <= lesson.cards; card++) {
      await expect(
        page.getByRole('progressbar', { name: `Card ${card} of ${lesson.cards}` }),
      ).toBeVisible();
      await onCard?.();
      for (const spot of await markersOutOfView(page)) hidden.push(`${path} card ${card}: ${spot}`);
      if (card < lesson.cards) await page.getByRole('button', { name: 'Next' }).click();
    }
  }
  return hidden;
}

/** Plays a lesson with every answer right, from its first card back to Learn. */
export async function playEndToEnd(page: Page, path: string, seed: number) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const lesson = lessonFile(path);
  expect(lesson.cards).toBeGreaterThan(0);
  const m = new LessonMirror(lesson.meta.quiz, {
    seed,
    cardCount: lesson.cards,
    tuning: lesson.meta.tuning,
  });

  await page.goto(`./#/lesson/${lesson.meta.id}?seed=${seed}`);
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
}
