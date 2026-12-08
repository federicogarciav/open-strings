import { expect, test, type Page } from '@playwright/test';
import { createReview, reviewReducer, type ReviewState } from '../src/engine';
import type { SrsItem } from '../src/storage';
import { TUNINGS } from '../src/theory';
import { respond } from './lesson-play';
import { seedSrs } from './progress';

// docs/PLAN.md F12.3: SRS review on the built app. Items saved as due show as a count on the
// Practice tab and its review card; reviewing some of them moves those out of today, and the count
// is still right after a reload. A review opened with ?seed= asks the same questions as the pure
// one built here, so the test knows each answer.

const SEED = 21;
const at = '2026-01-01T10:00:00.000Z';
const item = (id: string, kind: SrsItem['kind'], due: string): SrsItem => ({
  id,
  kind,
  box: 2,
  due,
  seen: 3,
  correct: 2,
  lastAt: at,
  updatedAt: at,
});
// Three due long ago, oldest first; one due far ahead.
const ITEMS = [
  item('note:standard:s6f5', 'note', '2026-01-02T00:00:00.000Z'),
  item('note:standard:s5f3', 'note', '2026-01-03T00:00:00.000Z'),
  item('interval:P5', 'interval', '2026-01-04T00:00:00.000Z'),
  item('key:G:IV', 'keyChord', '2099-01-01T00:00:00.000Z'),
];

const badge = (page: Page) =>
  page.getByRole('navigation', { name: 'Main' }).getByTestId('due-badge');
const reviewCard = (page: Page) => page.getByRole('region', { name: 'Review' });

test('reviewing due items lowers the due count, and it stays lower after a reload', async ({
  page,
}) => {
  await seedSrs(page, ITEMS);
  await page.goto(`./#/practice?seed=${SEED}`);
  await expect(badge(page)).toHaveText('3');
  await expect(
    page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Practice, 3 due' }),
  ).toBeVisible();
  await expect(reviewCard(page).getByText('3 due', { exact: true })).toBeVisible();

  await reviewCard(page).getByRole('button', { name: 'Start review' }).click();
  await expect(page).toHaveURL(/#\/review\?seed=21$/);

  let m: ReviewState = createReview({
    items: ITEMS,
    tuning: TUNINGS.standard,
    seed: SEED,
    now: new Date(),
    startedAt: 0,
  });
  // Due first, oldest first, then the weakest of the rest.
  expect(m.items.map((i) => i.id)).toEqual(ITEMS.map((i) => i.id));
  // Two of the three due items, one right and one wrong: both move out of today.
  for (const right of [true, false]) {
    const q = m.questions[m.index]!;
    await expect(page.getByRole('heading', { level: 2, name: q.prompt })).toBeVisible();
    await respond(page, q, right);
    await page.getByRole('button', { name: 'Check' }).click();
    await expect(page.getByTestId('feedback')).toHaveAttribute(
      'data-result',
      right ? 'correct' : 'wrong',
    );
    m = reviewReducer(m, { type: 'answer', correct: right, ms: 0, at: 0 });
    await page.getByRole('button', { name: 'Continue' }).click();
    m = reviewReducer(m, { type: 'continue', at: 0 });
    await expect(page.getByTestId('feedback')).toHaveCount(0);
  }
  await page.getByRole('button', { name: 'End review' }).click();
  await expect(page.getByRole('heading', { name: 'Review done' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/#\/practice$/);
  await expect(badge(page)).toHaveText('1');

  await page.reload();
  await expect(badge(page)).toHaveText('1');
  await expect(reviewCard(page).getByText('1 due', { exact: true })).toBeVisible();
});

test('the badge goes away once nothing is due, after a reload too', async ({ page }) => {
  await seedSrs(page, [ITEMS[0], ITEMS[3]]);
  await page.goto(`./#/review?seed=${SEED}`);
  const m = createReview({
    items: [ITEMS[0]!, ITEMS[3]!],
    tuning: TUNINGS.standard,
    seed: SEED,
    now: new Date(),
    startedAt: 0,
  });
  const q = m.questions[0]!;
  await expect(page.getByRole('heading', { level: 2, name: q.prompt })).toBeVisible();
  await respond(page, q, true);
  await page.getByRole('button', { name: 'Check' }).click();
  await expect(page.getByTestId('feedback')).toHaveAttribute('data-result', 'correct');
  await page.getByRole('button', { name: 'End review' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/#\/practice$/);
  await expect(reviewCard(page).getByText('Nothing due', { exact: true })).toBeVisible();
  await expect(badge(page)).toHaveCount(0);
  await page.reload();
  await expect(reviewCard(page).getByText('Nothing due', { exact: true })).toBeVisible();
  await expect(badge(page)).toHaveCount(0);
});
