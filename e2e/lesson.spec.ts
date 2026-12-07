import { expect, test, type Page } from '@playwright/test';
import {
  createLessonSession,
  currentQuestion,
  isChoiceQuestion,
  isTapQuestion,
  sessionReducer,
  type Question,
  type SessionEvent,
  type SessionState,
} from '../src/engine';
import { TUNINGS } from '../src/theory';
import { readLessonFile } from './lesson-file';

// docs/PLAN.md F7.3. The test plays the fixture lesson with a pinned seed and runs the same pure
// session next to the page, so it always knows which question is on screen and its answer. Since
// F8.1 the lesson is an MDX file; the test reads its quiz from the file's frontmatter.
const FIXTURE_LESSON = readLessonFile('content/fixtures/low-e.mdx');

const SEED = 11;
const CARDS = 3;

class Mirror {
  s: SessionState;
  constructor(hearts = 5) {
    this.s = createLessonSession({
      quiz: FIXTURE_LESSON.quiz,
      tuning: TUNINGS.standard,
      seed: SEED,
      hearts,
      cardCount: CARDS,
      startedAt: 0,
    });
  }
  apply(...events: SessionEvent[]) {
    for (const e of events) this.s = sessionReducer(this.s, e);
  }
  get question(): Question {
    const shown = currentQuestion(this.s);
    if (!shown) throw new Error(`No question in phase ${this.s.phase}`);
    return shown.question;
  }
}

async function open(page: Page) {
  await page.goto(`./#/lesson/${FIXTURE_LESSON.id}?seed=${SEED}`);
  await expect(page.getByRole('heading', { level: 2, name: 'Seven letters' })).toBeVisible();
}

async function throughCards(page: Page, m: Mirror) {
  for (let i = 0; i < CARDS - 1; i++) await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Start quiz' }).click();
  m.apply(...Array.from({ length: CARDS }, () => ({ type: 'nextCard' }) as const));
}

const cell = (page: Page, p: { string: number; fret: number }) =>
  page.getByRole('button', { name: `String ${p.string}, fret ${p.fret}`, exact: true });

/** Gives the answer on screen, right or wrong, without checking it yet. */
async function respond(page: Page, q: Question, right: boolean) {
  await expect(page.getByRole('heading', { level: 2, name: q.prompt, exact: true })).toBeVisible();
  if (isChoiceQuestion(q)) {
    const index = right ? q.answer : (q.answer + 1) % q.payload.options.length;
    await page.getByRole('radio', { name: q.payload.options[index]!, exact: true }).click();
  } else if (isTapQuestion(q)) {
    const key = (p: { string: number; fret: number }) => `${p.string}:${p.fret}`;
    const answers = new Set(q.answer.map(key));
    const [from, to] = q.payload.board.fretRange;
    const miss = q.payload.board.strings
      .flatMap((string) =>
        Array.from({ length: to - from + 1 }, (_, i) => ({ string, fret: from + i })),
      )
      .find((p) => !answers.has(key(p)))!;
    const spots = right ? (q.payload.mode === 'any' ? q.answer.slice(0, 1) : q.answer) : [miss];
    for (const p of spots) await cell(page, p).click();
  } else {
    throw new Error(`The fixture has no ${q.type} questions`);
  }
}

async function answer(page: Page, m: Mirror, right: boolean) {
  await respond(page, m.question, right);
  await page.getByRole('button', { name: 'Check' }).click();
  await expect(page.getByTestId('feedback')).toHaveAttribute(
    'data-result',
    right ? 'correct' : 'wrong',
  );
  await page.getByRole('button', { name: 'Continue' }).click();
  m.apply({ type: 'answer', correct: right, ms: 0, at: 0 }, { type: 'continue' });
}

const hearts = (page: Page, n: number) => page.getByRole('img', { name: `${n} of 5 hearts` });

type Stored = {
  progress: {
    completedLessons: Record<string, { bestAccuracy: number; timesDone: number }>;
    xp: { total: number; byDay: Record<string, number> };
    hearts: { current: number };
  };
  attempts: { source: string; correct: boolean }[];
  srs: { id: string; kind: string; box: number }[];
};

const stored = (page: Page) =>
  page.evaluate(() => {
    const read = (key: string) => JSON.parse(localStorage.getItem(key) ?? 'null') as unknown;
    return {
      progress: read('os:v1:progress'),
      attempts: read('os:v1:attempts') ?? [],
      srs: read('os:v1:srs') ?? [],
    };
  }) as Promise<Stored>;

test('complete the fixture lesson with mistakes, hit 0 hearts, refill, finish; results saved after reload', async ({
  page,
}) => {
  // About 30 screens tapped through: under a full parallel run that can pass the default 30 s.
  test.slow();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const m = new Mirror();
  await open(page);
  await throughCards(page, m);
  await expect(hearts(page, 5)).toBeVisible();

  // Five mistakes: each costs a heart and goes to the back of the queue.
  for (let i = 0; i < 5; i++) await answer(page, m, false);
  expect(m.s.phase).toBe('outOfHearts');
  await expect(hearts(page, 0)).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Out of hearts' })).toBeVisible();

  await page.getByRole('button', { name: 'Start refill round' }).click();
  m.apply({ type: 'startRefill' });
  await expect(page.getByText('Refill round', { exact: true })).toBeVisible();
  await answer(page, m, false);
  await expect(hearts(page, 0)).toBeVisible();
  for (let i = 0; i < 3; i++) await answer(page, m, true);
  expect(m.s.phase).toBe('quiz');
  await expect(hearts(page, 3)).toBeVisible();
  await expect(page.getByText('Refill round', { exact: true })).toHaveCount(0);

  // The lesson resumes where it stopped: the five missed questions, now answered right.
  while (m.s.phase === 'quiz') await answer(page, m, true);
  expect(m.s.phase).toBe('results');

  await expect(page.getByRole('heading', { level: 2, name: 'Lesson complete' })).toBeVisible();
  await expect(page.getByText('+10 XP')).toBeVisible();
  await expect(page.getByTestId('result-accuracy')).toHaveText('50%');
  await expect(page.getByTestId('result-time')).toHaveText(/^\d+:\d{2}$/);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/#\/learn$/);

  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Learn' })).toBeVisible();
  const saved = await stored(page);
  expect(saved.progress.completedLessons[FIXTURE_LESSON.id]).toEqual(
    expect.objectContaining({ bestAccuracy: 0.5, timesDone: 1 }),
  );
  expect(saved.progress.xp.total).toBe(10);
  expect(Object.values(saved.progress.xp.byDay)).toEqual([10]);
  expect(saved.progress.hearts.current).toBe(3);
  // 10 lesson answers (5 wrong, 5 right) and 4 refill answers.
  expect(saved.attempts.filter((a) => a.source === 'lesson')).toHaveLength(10);
  expect(saved.attempts.filter((a) => a.source === 'refill')).toHaveLength(4);
  // The lesson tags notes: each note fact it asked about now has a box 0 item.
  const noteFacts = new Set(
    m.s.questions.flatMap((q) => (q.srsItemId?.startsWith('note:') ? [q.srsItemId] : [])),
  );
  expect(noteFacts.size).toBeGreaterThan(0);
  expect(new Set(saved.srs.map((i) => i.id))).toEqual(noteFacts);
  expect(saved.srs.every((i) => i.kind === 'note' && i.box === 0)).toBe(true);
  expect(errors).toEqual([]);
});

test('rotate mid-quiz keeps position', async ({ page }) => {
  const m = new Mirror();
  await open(page);
  await throughCards(page, m);
  await answer(page, m, true);
  await answer(page, m, false);
  await expect(hearts(page, 4)).toBeVisible();

  // Half-way through the third question: the answer is picked but not checked yet.
  const q = m.question;
  await respond(page, q, true);
  const progress = await page.getByRole('progressbar').getAttribute('aria-valuenow');
  expect(progress).toBe('20');

  const size = page.viewportSize()!;
  await page.setViewportSize({ width: size.height, height: size.width });
  await expect(page.getByRole('heading', { level: 2, name: q.prompt, exact: true })).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', progress!);
  await expect(hearts(page, 4)).toBeVisible();

  // The pick survived too: checking it now gets it right.
  await page.getByRole('button', { name: 'Check' }).click();
  await expect(page.getByTestId('feedback')).toHaveAttribute('data-result', 'correct');

  // And back again.
  await page.setViewportSize(size);
  await expect(page.getByTestId('feedback')).toHaveAttribute('data-result', 'correct');
  await expect(page.getByRole('heading', { level: 2, name: q.prompt, exact: true })).toBeVisible();
});

test('an unknown lesson goes back to Learn', async ({ page }) => {
  await page.goto('./#/lesson/no-such-lesson');
  await expect(page).toHaveURL(/#\/learn$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Learn' })).toBeVisible();
});

test('quitting asks first, then goes back to Learn', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Quit lesson' }).click();
  const dialog = page.getByRole('dialog', { name: 'Quit this lesson?' });
  await dialog.getByRole('button', { name: 'Keep going' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Seven letters' })).toBeVisible();
  await page.getByRole('button', { name: 'Quit lesson' }).click();
  await dialog.getByRole('button', { name: 'Quit', exact: true }).click();
  await expect(page).toHaveURL(/#\/learn$/);
  // The lesson was replaced in the history: Back doesn't reopen it.
  await page.goBack();
  await expect(page).not.toHaveURL(/#\/lesson\//);
});
