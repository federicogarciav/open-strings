// The lesson session (docs/PLAN.md F7.1, sections 3 and 5): cards, then the quiz. A wrong answer
// costs a heart and goes to the back of the queue; at 0 hearts the quiz pauses for a refill round
// (+1 heart per right answer, back to the lesson at 3); the lesson ends once every question has
// been answered right once. Pure: the player feeds it events and draws what it returns.
import type { SrsItem } from '../storage';
import type { Tuning } from '../theory';
import { generateQuestion, type Difficulty, type GeneratorId, type Question } from './generators';
import { createRng, type Rng } from './rng';
import { itemQuestion } from './srs/items';
import { refillItems } from './srs/select';

export const MAX_HEARTS = 5;
/** Section 5: the refill round ends, and the lesson resumes, at this many hearts. */
export const RESUME_HEARTS = 3;
/** Section 3: 3 to 5 easy review questions. The round cycles them until the hearts are back. */
export const REFILL_POOL_SIZE = 5;

/** An authored question in lesson frontmatter (section 8). */
export type StaticQuestion = {
  kind: 'multipleChoice';
  prompt: string;
  options: string[];
  /** Index of the right option as written. */
  answer: number;
};

/** One line of a lesson's quiz (section 4). */
export type QuizSpec =
  | { type: 'generated'; generator: GeneratorId; params: Record<string, unknown>; count: number }
  | { type: 'static'; question: StaticQuestion };

function questionFrom(spec: QuizSpec, tuning: Tuning, rng: Rng, difficulty: Difficulty) {
  if (spec.type === 'generated') {
    return generateQuestion(spec.generator, spec.params, tuning, rng, difficulty);
  }
  const { prompt, options, answer } = spec.question;
  return generateQuestion(spec.question.kind, { prompt, options, answer }, tuning, rng, difficulty);
}

/** Draws per question before a quiz settles for asking a fact again (its pool has run out). */
export const MAX_DRAWS = 100;

/** What a question asks about: its SRS fact, or its prompt when it has none. */
const factOf = (q: Question) => q.srsItemId ?? q.prompt;

/** What the player gets. An id won't do: it also carries the option order and the spec's window. */
const screenOf = (q: Question) =>
  JSON.stringify([
    q.type,
    q.prompt,
    'board' in q.payload && q.payload.board?.shown,
    q.sound?.notes,
  ]);

/**
 * The lesson's questions: each spec `count` times (static ones once), in the order written. A
 * generated question that asks a fact the quiz already has is drawn again, so the same note isn't
 * asked twice while the spec has others to ask. Once its facts run out (every question on one
 * interval, say), the first draw with a prompt, dots or sound the quiz hasn't had is used.
 */
export function buildQuestions(
  quiz: readonly QuizSpec[],
  tuning: Tuning,
  rng: Rng,
  difficulty: Difficulty = 1,
): Question[] {
  const asked = new Set<string>();
  const screens = new Set<string>();
  return quiz.flatMap((spec) => {
    const count = spec.type === 'generated' ? spec.count : 1;
    return Array.from({ length: count }, () => {
      let q = questionFrom(spec, tuning, rng, difficulty);
      let unseen = screens.has(screenOf(q)) ? undefined : q;
      for (let draw = 1; draw < MAX_DRAWS && asked.has(factOf(q)); draw++) {
        q = questionFrom(spec, tuning, rng, difficulty);
        unseen ??= screens.has(screenOf(q)) ? undefined : q;
      }
      if (asked.has(factOf(q))) q = unseen ?? q;
      asked.add(factOf(q));
      screens.add(screenOf(q));
      return q;
    });
  });
}

/**
 * Easy questions for the refill round (F12.3): the player's strongest SRS items first, at
 * difficulty 1, then one per spec of the lesson, going round it until there are `size`.
 */
export function buildRefillPool(
  quiz: readonly QuizSpec[],
  tuning: Tuning,
  rng: Rng,
  size: number = REFILL_POOL_SIZE,
  srsItems: readonly SrsItem[] = [],
): Question[] {
  if (quiz.length === 0) throw new Error('A lesson needs a quiz to build a refill round from');
  const known = refillItems(srsItems, tuning.id, size).flatMap((item) => {
    try {
      const q = itemQuestion(item.id, tuning, rng, 1);
      return q ? [q] : [];
    } catch {
      return []; // an item with no question in this tuning: the lesson fills its place
    }
  });
  return [
    ...known,
    ...Array.from({ length: size - known.length }, (_, i) =>
      questionFrom(quiz[i % quiz.length]!, tuning, rng, 1),
    ),
  ];
}

export type Phase = 'cards' | 'quiz' | 'outOfHearts' | 'refill' | 'results';
export type Source = 'lesson' | 'refill';

/** A question waiting in the quiz: its index in `questions` and how often it was missed. */
export type QueueEntry = { index: number; tries: number };

export type AnswerRecord = {
  question: Question;
  correct: boolean;
  /** How long the player took. */
  ms: number;
  /** When they checked, in epoch ms. */
  at: number;
  source: Source;
};

export type SessionState = {
  phase: Phase;
  cardIndex: number;
  cardCount: number;
  questions: Question[];
  /** The quiz still to answer right; the head is on screen. */
  queue: QueueEntry[];
  refillPool: Question[];
  /** How many refill questions have been answered; the pool is used round and round. */
  refillIndex: number;
  hearts: number;
  /** Set between Check and Continue: the question stays on screen with its feedback. */
  pending: { correct: boolean } | null;
  answers: AnswerRecord[];
  startedAt: number;
  finishedAt: number | null;
};

export type SessionEvent =
  | { type: 'nextCard' }
  | { type: 'prevCard' }
  | { type: 'startRefill' }
  | { type: 'answer'; correct: boolean; ms: number; at: number }
  | { type: 'continue' };

const clampHearts = (n: number) => Math.min(MAX_HEARTS, Math.max(0, Math.floor(n)));

/** Out of hearts goes to the refill round first; otherwise the quiz. */
const quizOrRefill = (hearts: number): Phase => (hearts > 0 ? 'quiz' : 'outOfHearts');

export function startSession(opts: {
  cardCount: number;
  questions: Question[];
  refillPool: Question[];
  hearts: number;
  startedAt: number;
}): SessionState {
  if (opts.questions.length === 0) throw new Error('A lesson needs at least one question');
  if (opts.refillPool.length === 0) throw new Error('A lesson needs refill questions');
  if (opts.cardCount < 0) throw new Error('The card count cannot be negative');
  const hearts = clampHearts(opts.hearts);
  return {
    phase: opts.cardCount > 0 ? 'cards' : quizOrRefill(hearts),
    cardIndex: 0,
    cardCount: opts.cardCount,
    questions: opts.questions,
    queue: opts.questions.map((_, index) => ({ index, tries: 0 })),
    refillPool: opts.refillPool,
    refillIndex: 0,
    hearts,
    pending: null,
    answers: [],
    startedAt: opts.startedAt,
    finishedAt: null,
  };
}

/** A session from lesson content: questions from `seed`, the refill pool from the next seed. */
export function createLessonSession(opts: {
  quiz: readonly QuizSpec[];
  tuning: Tuning;
  seed: number;
  hearts: number;
  cardCount: number;
  startedAt: number;
  /** The player's SRS items: the refill round asks the strongest of them first. */
  srsItems?: readonly SrsItem[];
}): SessionState {
  return startSession({
    cardCount: opts.cardCount,
    questions: buildQuestions(opts.quiz, opts.tuning, createRng(opts.seed)),
    refillPool: buildRefillPool(
      opts.quiz,
      opts.tuning,
      createRng(opts.seed + 1),
      REFILL_POOL_SIZE,
      opts.srsItems,
    ),
    hearts: opts.hearts,
    startedAt: opts.startedAt,
  });
}

/** The question on screen, with a key that is new each time a question is shown again. */
export function currentQuestion(
  s: SessionState,
): { question: Question; key: string; source: Source } | null {
  if (s.phase === 'quiz') {
    const head = s.queue[0]!;
    return {
      question: s.questions[head.index]!,
      key: `q${head.index}.${head.tries}`,
      source: 'lesson',
    };
  }
  if (s.phase === 'refill') {
    return {
      question: s.refillPool[s.refillIndex % s.refillPool.length]!,
      key: `r${s.refillIndex}`,
      source: 'refill',
    };
  }
  return null;
}

function answer(s: SessionState, correct: boolean, ms: number, at: number): SessionState {
  const shown = currentQuestion(s);
  if (!shown || s.pending) return s;
  const lesson = shown.source === 'lesson';
  // A lesson mistake costs a heart; a right refill answer gives one back.
  const delta = lesson ? (correct ? 0 : -1) : correct ? 1 : 0;
  return {
    ...s,
    hearts: clampHearts(s.hearts + delta),
    pending: { correct },
    answers: [...s.answers, { question: shown.question, correct, ms, at, source: shown.source }],
  };
}

function next(s: SessionState): SessionState {
  if (!s.pending) return s;
  const settled = { ...s, pending: null };
  if (s.phase === 'refill') {
    const refillIndex = s.refillIndex + 1;
    return { ...settled, refillIndex, phase: s.hearts >= RESUME_HEARTS ? 'quiz' : 'refill' };
  }
  const [head, ...rest] = s.queue;
  if (s.pending.correct) {
    if (rest.length === 0) {
      return { ...settled, queue: rest, phase: 'results', finishedAt: s.answers.at(-1)!.at };
    }
    return { ...settled, queue: rest, phase: quizOrRefill(s.hearts) };
  }
  const queue = [...rest, { index: head!.index, tries: head!.tries + 1 }];
  return { ...settled, queue, phase: quizOrRefill(s.hearts) };
}

export function sessionReducer(s: SessionState, e: SessionEvent): SessionState {
  switch (e.type) {
    case 'nextCard':
      if (s.phase !== 'cards') return s;
      if (s.cardIndex + 1 < s.cardCount) return { ...s, cardIndex: s.cardIndex + 1 };
      return { ...s, phase: quizOrRefill(s.hearts) };
    case 'prevCard':
      if (s.phase !== 'cards' || s.cardIndex === 0) return s;
      return { ...s, cardIndex: s.cardIndex - 1 };
    case 'startRefill':
      return s.phase === 'outOfHearts' ? { ...s, phase: 'refill' } : s;
    case 'answer':
      return answer(s, e.correct, e.ms, e.at);
    case 'continue':
      return next(s);
  }
}

/** Share of the quiz answered right, 0 to 1. */
export const quizProgress = (s: SessionState): number =>
  (s.questions.length - s.queue.length) / s.questions.length;

/** Lesson answers only (refill answers don't count): accuracy, mistakes and the time taken. */
export function sessionSummary(s: SessionState) {
  const lesson = s.answers.filter((a) => a.source === 'lesson');
  const correct = lesson.filter((a) => a.correct).length;
  return {
    answered: lesson.length,
    correct,
    mistakes: lesson.length - correct,
    accuracy: lesson.length === 0 ? 0 : correct / lesson.length,
    ms: s.finishedAt === null ? 0 : s.finishedAt - s.startedAt,
  };
}
