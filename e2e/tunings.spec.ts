import { expect, test, type Page } from '@playwright/test';
import { createPractice, findDrill, practiceReducer, type TapQuestion } from '../src/engine';
import { TUNINGS, noteAt } from '../src/theory';
import { LessonMirror, answer, respond, throughCards } from './lesson-play';
import { UNIT_1_TO_5, seedCompleted } from './progress';
import { lessonFile } from './unit-lesson';

// docs/PLAN.md F14.1: the tuning in the settings reaches the drills, and a lesson that pins its
// own tuning plays in it without touching the settings.

const SEED = 11;

const tuningButton = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Tuning' }).getByRole('button', { name, exact: true });

const savedSettings = (page: Page) => page.evaluate(() => localStorage.getItem('os:v1:settings'));

test('switch to FACGCE, run a find-note drill, answers match FACGCE', async ({ page }) => {
  await seedCompleted(page, UNIT_1_TO_5);
  await page.goto('./#/profile');
  await tuningButton(page, 'FACGCE').tap();
  await expect(tuningButton(page, 'FACGCE')).toHaveAttribute('aria-pressed', 'true');

  await page.goto(`./#/practice?seed=${SEED}`);
  await page.getByRole('button', { name: /^Find the note/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Find the note' });
  await sheet.getByRole('radio', { name: /^Level 1\b/ }).check();
  await sheet.getByRole('radio', { name: 'Endless' }).check();
  await sheet.getByRole('button', { name: 'Start' }).click();
  await expect(page).toHaveURL(/#\/practice\/findNote\/1\?/);
  await expect(
    page.getByRole('main', { name: /^Find the note/ }).getByTestId('tuning-badge'),
  ).toHaveText(/FACGCE/);

  let s = createPractice({
    level: findDrill('findNote')!.levels[0]!,
    tuning: TUNINGS.facgce,
    seed: SEED,
    length: 'endless',
    startedAt: 0,
  });
  const asked: TapQuestion[] = [];
  for (let i = 0; i < 6; i++) {
    const q = s.question as TapQuestion;
    asked.push(q);
    await expect(page.getByTestId('fretboard').first()).toHaveAttribute('data-tuning', 'facgce');
    await respond(page, q, true);
    await page.getByRole('button', { name: 'Check' }).click();
    // The app grades the FACGCE spots right.
    await expect(page.getByTestId('feedback')).toHaveAttribute('data-result', 'correct');
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByTestId('feedback')).toHaveCount(0);
    s = practiceReducer(s, { type: 'answer', correct: true, ms: 0, at: 0 });
    s = practiceReducer(s, { type: 'continue', at: 0 });
  }

  const pcs = (t: keyof typeof TUNINGS, q: TapQuestion) =>
    new Set(q.answer.map((p) => noteAt(TUNINGS[t], p).pc));
  // Every answer is one note in FACGCE, and some of them would be other notes in standard.
  expect(asked.every((q) => pcs('facgce', q).size === 1)).toBe(true);
  expect(asked.some((q) => [...pcs('standard', q)].some((pc) => !pcs('facgce', q).has(pc)))).toBe(
    true,
  );
});

test('a drop D lesson uses drop D even when settings say standard, and settings are unchanged after', async ({
  page,
}) => {
  test.slow();
  const lesson = lessonFile('content/units/05-power-chords/03-drop-d.mdx');
  expect(lesson.meta.tuning).toBe('dropD');
  await page.goto('./#/profile');
  await expect(tuningButton(page, 'Standard (E A D G B E)')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const before = await savedSettings(page);

  await page.goto(`./#/lesson/${lesson.meta.id}?seed=${SEED}`);
  await expect(page.getByTestId('tuning-badge')).toHaveText(/Drop D/);
  await expect(page.getByTestId('fretboard').first()).toHaveAttribute('data-tuning', 'dropD');
  const m = new LessonMirror(lesson.meta.quiz, {
    seed: SEED,
    cardCount: lesson.cards,
    tuning: 'dropD',
  });
  await throughCards(page, m, lesson.cards);
  // The quiz is asked in drop D: the mirror built in drop D knows every answer.
  while (m.s.phase === 'quiz') await answer(page, m, true);
  await expect(page.getByTestId('result-accuracy')).toHaveText('100%');

  expect(await savedSettings(page)).toEqual(before);
  await page.goto('./#/profile');
  await expect(tuningButton(page, 'Standard (E A D G B E)')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});
