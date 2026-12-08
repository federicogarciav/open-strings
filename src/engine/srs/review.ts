// The review session (docs/PLAN.md F12.3, section 5): one question per item that select.ts picks,
// no hearts, 1 XP per right answer. Pure: the review screen feeds the run events and saves what
// it returns.
import type { SrsItem } from '../../storage';
import type { Tuning } from '../../theory';
import type { Question } from '../generators';
import { XP_PER_CORRECT, type PracticeSummary } from '../practice';
import { createRng } from '../rng';
import { itemQuestion } from './items';
import { reviewItems } from './select';

export type ReviewAnswerRecord = {
  question: Question;
  item: SrsItem;
  correct: boolean;
  /** How long the player took. */
  ms: number;
  /** When they checked, in epoch ms. */
  at: number;
};

export type ReviewState = {
  phase: 'question' | 'results';
  /** The items asked, in order, and one question for each. */
  items: SrsItem[];
  questions: Question[];
  /** The question on screen. */
  index: number;
  /** Set between Check and Continue: the question stays on screen with its feedback. */
  pending: { correct: boolean } | null;
  answers: ReviewAnswerRecord[];
  startedAt: number;
  finishedAt: number | null;
};

export type ReviewEvent =
  | { type: 'answer'; correct: boolean; ms: number; at: number }
  | { type: 'continue'; at: number }
  | { type: 'end'; at: number };

/**
 * A review of the items due now (then the weakest). Each question has its own rng from the seed,
 * so a run can be replayed question by question. An item whose question can't be built (saved
 * data from an older version, say) is left out rather than stopping the review.
 */
export function createReview(opts: {
  items: readonly SrsItem[];
  tuning: Tuning;
  seed: number;
  now: Date;
  startedAt: number;
}): ReviewState {
  const asked: { item: SrsItem; question: Question }[] = [];
  reviewItems(opts.items, opts.tuning.id, opts.now).forEach((item, n) => {
    const rng = createRng((opts.seed + Math.imul(n + 1, 0x9e3779b1)) | 0);
    try {
      const question = itemQuestion(item.id, opts.tuning, rng);
      if (question) asked.push({ item, question });
    } catch {
      // No question for this item in this tuning: skip it.
    }
  });
  return {
    phase: asked.length > 0 ? 'question' : 'results',
    items: asked.map((a) => a.item),
    questions: asked.map((a) => a.question),
    index: 0,
    pending: null,
    answers: [],
    startedAt: opts.startedAt,
    finishedAt: asked.length > 0 ? null : opts.startedAt,
  };
}

const results = (s: ReviewState, at: number): ReviewState => ({
  ...s,
  phase: 'results',
  pending: null,
  finishedAt: at,
});

export function reviewReducer(s: ReviewState, e: ReviewEvent): ReviewState {
  if (s.phase === 'results') return s;
  switch (e.type) {
    case 'answer': {
      if (s.pending) return s;
      const record = {
        question: s.questions[s.index]!,
        item: s.items[s.index]!,
        correct: e.correct,
        ms: e.ms,
        at: e.at,
      };
      return { ...s, pending: { correct: e.correct }, answers: [...s.answers, record] };
    }
    case 'continue': {
      if (!s.pending) return s;
      if (s.index + 1 >= s.questions.length) return results(s, e.at);
      return { ...s, index: s.index + 1, pending: null };
    }
    case 'end':
      return results(s, e.at);
  }
}

/** Share of the review answered, 0 to 1. */
export const reviewProgress = (s: ReviewState): number =>
  s.questions.length === 0 ? 1 : s.answers.length / s.questions.length;

/** Section 5: 1 XP per right answer, as in practice. */
export function reviewSummary(s: ReviewState): PracticeSummary {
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
