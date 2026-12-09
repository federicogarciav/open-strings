import { expect, type Page } from '@playwright/test';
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
import type { LessonFrontmatter } from '../src/content/schema';
import { TUNINGS, type TuningId } from '../src/theory';

// Playing a lesson in an e2e test. A lesson opened with ?seed= asks the same questions as the pure
// session built here with that seed, so the test always knows which question is on screen and its
// answer (docs/PLAN.md F7.3).

export class LessonMirror {
  s: SessionState;
  constructor(
    quiz: LessonFrontmatter['quiz'],
    opts: { seed: number; cardCount: number; hearts?: number; tuning?: TuningId },
  ) {
    this.s = createLessonSession({
      quiz,
      // A lesson that pins a tuning (drop D) is asked in it; the others follow the settings.
      tuning: TUNINGS[opts.tuning ?? 'standard'],
      seed: opts.seed,
      hearts: opts.hearts ?? 5,
      cardCount: opts.cardCount,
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

/** Taps Next through the cards, then Start quiz. */
export async function throughCards(page: Page, m: LessonMirror, cards: number) {
  for (let i = 0; i < cards - 1; i++) await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Start quiz' }).click();
  m.apply(...Array.from({ length: cards }, () => ({ type: 'nextCard' }) as const));
}

export const cell = (page: Page, p: { string: number; fret: number }) =>
  page.getByRole('button', { name: `String ${p.string}, fret ${p.fret}`, exact: true });

/** Gives the answer on screen, right or wrong, without checking it yet. */
export async function respond(page: Page, q: Question, right: boolean) {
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
    for (const p of spots) {
      // A fret past the portrait window has to be panned to first. Mobile WebKit has no wheel or
      // swipe here, and the board undoes a scroll nobody asked for, so pan by focusing the cell.
      await cell(page, p).focus();
      await cell(page, p).click();
    }
  } else if (q.type === 'spellChord') {
    // Wrong = every chord tone but one.
    for (const pc of right ? q.answer : q.answer.slice(0, -1)) {
      await page.getByRole('button', { name: pc, exact: true }).click();
    }
  } else if (q.type === 'spellScale') {
    // Wrong = the right notes with the first one put last.
    for (const pc of right ? q.answer : [...q.answer.slice(1), q.answer[0]!]) {
      await page.getByRole('button', { name: `Add ${pc}`, exact: true }).click();
    }
  } else {
    // Every type is answered above today, so q is never here; the cast keeps the message for a new type.
    throw new Error(`No e2e answer for ${(q as Question).type} questions yet`);
  }
}

/** Answers the question on screen, checks it, and moves on. */
export async function answer(page: Page, m: LessonMirror, right: boolean) {
  await respond(page, m.question, right);
  await page.getByRole('button', { name: 'Check' }).click();
  await expect(page.getByTestId('feedback')).toHaveAttribute(
    'data-result',
    right ? 'correct' : 'wrong',
  );
  await page.getByRole('button', { name: 'Continue' }).click();
  m.apply({ type: 'answer', correct: right, ms: 0, at: 0 }, { type: 'continue' });
}
