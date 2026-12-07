// A practice run (docs/PLAN.md F11.2, section 5): questions from one drill level, a set of 20 or
// endless, no hearts, 1 XP per right answer. A wrong answer shows the right one and moves on; the
// run can end at any time. Pure: the Practice screen feeds it events and saves what it returns.
import type { SrsItem } from '../storage';
import type { Tuning } from '../theory';
import { drillQuestion, type DrillLevel } from './drills';
import type { Question } from './generators';
import { createRng } from './rng';

/** Section 3: an endless run or a 20-question set. */
export const PRACTICE_SET_SIZE = 20;
/** Section 5: practice pays 1 XP per right answer. */
export const XP_PER_CORRECT = 1;

export type PracticeLength = 'set' | 'endless';

export type PracticeAnswer = {
  question: Question;
  correct: boolean;
  /** How long the player took. */
  ms: number;
  /** When they checked, in epoch ms. */
  at: number;
};

export type PracticeState = {
  phase: 'question' | 'results';
  level: DrillLevel;
  tuning: Tuning;
  length: PracticeLength;
  seed: number;
  /** The question on screen. */
  question: Question;
  /** Set between Check and Continue: the question stays on screen with its feedback. */
  pending: { correct: boolean } | null;
  answers: PracticeAnswer[];
  startedAt: number;
  finishedAt: number | null;
};

export type PracticeEvent =
  | { type: 'answer'; correct: boolean; ms: number; at: number }
  | { type: 'continue'; at: number }
  | { type: 'end'; at: number };

/**
 * The n-th question of a run (from 0). Each has its own rng from the seed, so a run can be played
 * again question by question (the e2e tests do).
 */
function questionAt(
  s: Pick<PracticeState, 'level' | 'tuning' | 'seed'>,
  n: number,
  previous?: Question,
) {
  const rng = createRng((s.seed + Math.imul(n + 1, 0x9e3779b1)) | 0);
  return drillQuestion(s.level, s.tuning, rng, previous);
}

export function createPractice(opts: {
  level: DrillLevel;
  tuning: Tuning;
  seed: number;
  length: PracticeLength;
  startedAt: number;
}): PracticeState {
  const base = { level: opts.level, tuning: opts.tuning, seed: opts.seed };
  return {
    ...base,
    phase: 'question',
    length: opts.length,
    question: questionAt(base, 0),
    pending: null,
    answers: [],
    startedAt: opts.startedAt,
    finishedAt: null,
  };
}

const results = (s: PracticeState, at: number): PracticeState => ({
  ...s,
  phase: 'results',
  pending: null,
  finishedAt: at,
});

export function practiceReducer(s: PracticeState, e: PracticeEvent): PracticeState {
  if (s.phase === 'results') return s;
  switch (e.type) {
    case 'answer': {
      if (s.pending) return s;
      const answer = { question: s.question, correct: e.correct, ms: e.ms, at: e.at };
      return { ...s, pending: { correct: e.correct }, answers: [...s.answers, answer] };
    }
    case 'continue': {
      if (!s.pending) return s;
      if (s.length === 'set' && s.answers.length >= PRACTICE_SET_SIZE) return results(s, e.at);
      return {
        ...s,
        question: questionAt(s, s.answers.length, s.question),
        pending: null,
      };
    }
    case 'end':
      return results(s, e.at);
  }
}

/** How far through a set, 0 to 1; null for an endless run, which has no end to measure against. */
export const practiceProgress = (s: PracticeState): number | null =>
  s.length === 'set' ? s.answers.length / PRACTICE_SET_SIZE : null;

export type PracticeSummary = {
  answered: number;
  correct: number;
  /** 0 to 1; 0 when nothing was answered. */
  accuracy: number;
  xp: number;
  /** From the start to the end, or to the last answer while the run goes on. */
  ms: number;
};

export function practiceSummary(s: PracticeState): PracticeSummary {
  const answered = s.answers.length;
  const correct = s.answers.filter((a) => a.correct).length;
  const end = s.finishedAt ?? s.answers.at(-1)?.at ?? s.startedAt;
  return {
    answered,
    correct,
    accuracy: answered === 0 ? 0 : correct / answered,
    xp: correct * XP_PER_CORRECT,
    ms: Math.max(0, end - s.startedAt),
  };
}

/**
 * An SRS item after a practice answer: seen once more, right or not, and when. Moving it between
 * boxes is the scheduler's job (F12); updatedAt is the repository's.
 */
export const recordSrsAnswer = (item: SrsItem, correct: boolean, now: Date): SrsItem => ({
  ...item,
  seen: item.seen + 1,
  correct: item.correct + (correct ? 1 : 0),
  lastAt: now.toISOString(),
});
