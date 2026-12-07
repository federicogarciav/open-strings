import { expect, test, type Page } from '@playwright/test';
import {
  PRACTICE_SET_SIZE,
  createPractice,
  findDrill,
  practiceReducer,
  type PracticeLength,
  type PracticeState,
} from '../src/engine';
import { TUNINGS } from '../src/theory';
import { respond } from './lesson-play';
import { UNIT_1_TO_5, seedCompleted, seedProgress } from './progress';

// docs/PLAN.md F11.2: the Practice tab on the built app. A Practice tab opened with ?seed= starts
// runs with that seed, so the test plays the same run as the pure one built here and always knows
// the answer on screen.

const SEED = 11;
class PracticeMirror {
  s: PracticeState;
  constructor(drillId: string, level: number, length: PracticeLength) {
    this.s = createPractice({
      level: findDrill(drillId)!.levels[level - 1]!,
      tuning: TUNINGS.standard,
      seed: SEED,
      length,
      startedAt: 0,
    });
  }
}

/** Answers the question on screen, checks it, and moves on (Continue, unless told not to). */
async function play(page: Page, m: PracticeMirror, right: boolean, moveOn = true) {
  await respond(page, m.s.question, right);
  await page.getByRole('button', { name: 'Check' }).click();
  await expect(page.getByTestId('feedback')).toHaveAttribute(
    'data-result',
    right ? 'correct' : 'wrong',
  );
  m.s = practiceReducer(m.s, { type: 'answer', correct: right, ms: 0, at: 0 });
  if (!moveOn) return;
  await page.getByRole('button', { name: 'Continue' }).click();
  m.s = practiceReducer(m.s, { type: 'continue', at: 0 });
  // Name-note prompts are all alike, so the heading can't tell the next question has come: the
  // feedback going away does, before the next answer is tapped.
  await expect(page.getByTestId('feedback')).toHaveCount(0);
}

const saved = (page: Page, key: string) =>
  page.evaluate((k) => {
    const { localStorage: storage } = globalThis as unknown as {
      localStorage: { getItem(k: string): string | null };
    };
    return JSON.parse(storage.getItem(k) ?? 'null') as unknown;
  }, key);

const savedXp = async (page: Page) =>
  ((await saved(page, 'os:v1:progress')) as { xp: { total: number } } | null)?.xp.total ?? 0;
const savedAttempts = async (page: Page) =>
  ((await saved(page, 'os:v1:attempts')) as { source: string; correct: boolean }[] | null) ?? [];

/** Opens a drill's sheet on the Practice tab and starts it at a level and length. */
async function start(page: Page, drill: string, level: number, length: string) {
  await page.goto(`./#/practice?seed=${SEED}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Practice' })).toBeVisible();
  await page.getByRole('button', { name: new RegExp(`^${drill}`) }).click();
  const sheet = page.getByRole('dialog', { name: drill });
  await sheet.getByRole('radio', { name: new RegExp(`^Level ${level}\\b`) }).check();
  await sheet.getByRole('radio', { name: length }).check();
  await sheet.getByRole('button', { name: 'Start' }).click();
}

test('run a level-1 find-note drill to the end; XP increases', async ({ page }) => {
  // 20 questions, each tapped, checked and continued: long under a full parallel run.
  test.slow();
  const before = 40;
  await seedProgress(page, {
    completedLessons: Object.fromEntries(
      UNIT_1_TO_5.map((id) => [
        id,
        { firstAt: '2026-12-01T10:00:00.000Z', bestAccuracy: 1, timesDone: 1 },
      ]),
    ),
    xp: { total: before, byDay: { '2026-12-01': before } },
  });

  await start(page, 'Find the note', 1, '20 questions');
  await expect(page).toHaveURL(/#\/practice\/findNote\/1\?/);
  // No hearts in practice (section 5).
  await expect(page.getByRole('img', { name: /hearts/i })).toHaveCount(0);

  const m = new PracticeMirror('findNote', 1, 'set');
  for (let i = 0; i < PRACTICE_SET_SIZE; i++) {
    expect(m.s.question.type).toBe('findNote');
    await play(page, m, i !== 3);
  }
  expect(m.s.phase).toBe('results');

  const results = page.getByRole('region', { name: 'Practice done' });
  await expect(results).toBeVisible();
  await expect(results.getByTestId('result-correct')).toHaveText(`19/${PRACTICE_SET_SIZE}`);
  await expect(results.getByText('+19 XP')).toBeVisible();
  // 1 XP per right answer, saved through awardXp: XP, today's goal ring and the streak.
  expect(await savedXp(page)).toBe(before + 19);
  const attempts = await savedAttempts(page);
  expect(attempts).toHaveLength(PRACTICE_SET_SIZE);
  expect(attempts.every((a) => a.source === 'practice')).toBe(true);

  await results.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/#\/practice$/);
  await page.getByRole('link', { name: 'Learn' }).click();
  await expect(page.getByRole('progressbar', { name: 'Daily goal' })).toHaveAttribute(
    'aria-valuenow',
    '19',
  );
});

test('practice XP that reaches the daily goal lights the streak and celebrates', async ({
  page,
}) => {
  test.slow();
  await seedCompleted(page, UNIT_1_TO_5);
  await start(page, 'Name the note', 1, '20 questions');
  const m = new PracticeMirror('nameNote', 1, 'set');
  for (let i = 0; i < PRACTICE_SET_SIZE; i++) await play(page, m, true);

  const results = page.getByRole('region', { name: 'Practice done' });
  await expect(results.getByText('Daily goal reached')).toBeVisible();
  await expect(page.getByTestId('confetti')).toBeAttached();
  await results.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('link', { name: 'Learn' }).click();
  await expect(page.getByRole('img', { name: '1 day streak' })).toBeVisible();
});

test('endless mode exits anytime with stats saved', async ({ page }) => {
  await seedCompleted(page, UNIT_1_TO_5);
  await start(page, 'Name the note', 1, 'Endless');
  await expect(page).toHaveURL(/#\/practice\/nameNote\/1\?.*length=endless/);

  const m = new PracticeMirror('nameNote', 1, 'endless');
  await play(page, m, true);
  await play(page, m, false);
  await play(page, m, true);
  // Answered, feedback up, then out before Continue.
  await play(page, m, true, false);
  await page.getByRole('button', { name: 'End practice' }).click();

  const results = page.getByRole('region', { name: 'Practice done' });
  await expect(results.getByTestId('result-correct')).toHaveText('3/4');
  await expect(results.getByText('+3 XP')).toBeVisible();

  await page.reload();
  expect(await savedXp(page)).toBe(3);
  const attempts = await savedAttempts(page);
  expect(attempts.map((a) => a.correct)).toEqual([true, false, true, true]);
});

test('a locked drill says which lesson opens it and cannot start', async ({ page }) => {
  await page.goto('./#/practice');
  await page.getByRole('button', { name: /^Intervals/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Intervals' });
  await expect(sheet.getByRole('radio', { name: /^Level 1\b/ })).toBeDisabled();
  await expect(sheet.getByText(/lesson 4\.1/).first()).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Start' })).toBeDisabled();

  // A locked level by URL goes back to the Practice tab.
  await page.goto('./#/practice/intervals/1');
  await expect(page).toHaveURL(/#\/practice$/);
});

test('the level sheet opens with Start in reach, pinned below the levels', async ({ page }) => {
  // Section 7: the primary button is pinned at the bottom. The highest open level is already
  // picked, so starting is one tap, in either orientation.
  await seedCompleted(page, UNIT_1_TO_5);
  await page.goto('./#/practice');
  await page.getByRole('button', { name: /^Find the note/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Find the note' });
  await expect(sheet.getByRole('radio', { name: /^Level 1\b/ })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Start' })).toBeInViewport({ ratio: 1 });
});
