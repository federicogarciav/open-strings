import { fc, test } from '@fast-check/vitest';
import { expect } from 'vitest';
import type { Question } from './generators';
import {
  MAX_HEARTS,
  currentQuestion,
  sessionReducer,
  startSession,
  type SessionEvent,
  type SessionState,
} from './session';

// docs/PLAN.md F7.1: whatever the player does, the lesson ends, and it ends only once every
// question has been answered right exactly once.

const mc = (id: string): Question => ({
  id,
  type: 'multipleChoice',
  prompt: id,
  payload: { options: ['a', 'b'] },
  answer: 0,
  difficulty: 1,
});

const setup = fc.record({
  cardCount: fc.integer({ min: 0, max: 4 }),
  questions: fc.integer({ min: 1, max: 10 }),
  pool: fc.integer({ min: 1, max: 5 }),
  hearts: fc.integer({ min: 0, max: MAX_HEARTS }),
});

// Each move is what the player does on the screen in front of them; out-of-place ones (a card move
// during the quiz, Continue before Check) are part of the noise and must be harmless.
const move = fc.oneof(
  fc.constant<SessionEvent>({ type: 'nextCard' }),
  fc.constant<SessionEvent>({ type: 'prevCard' }),
  fc.constant<SessionEvent>({ type: 'startRefill' }),
  fc.constant<SessionEvent>({ type: 'continue' }),
  fc.boolean().map<SessionEvent>((correct) => ({ type: 'answer', correct, ms: 1, at: 1 })),
);

/** After the random moves, a player who always gets it right and always moves on. */
function finish(s: SessionState): SessionEvent {
  if (s.pending) return { type: 'continue' };
  switch (s.phase) {
    case 'cards':
      return { type: 'nextCard' };
    case 'outOfHearts':
      return { type: 'startRefill' };
    default:
      return { type: 'answer', correct: true, ms: 1, at: 2 };
  }
}

test.prop([setup, fc.array(move, { maxLength: 200 })])(
  'random answer sequences always terminate with every question answered right once',
  (opts, moves) => {
    const ids = Array.from({ length: opts.questions }, (_, i) => `q${i}`);
    let s = startSession({
      cardCount: opts.cardCount,
      questions: ids.map(mc),
      refillPool: Array.from({ length: opts.pool }, (_, i) => mc(`r${i}`)),
      hearts: opts.hearts,
      startedAt: 0,
    });
    const check = () => {
      expect(s.hearts).toBeGreaterThanOrEqual(0);
      expect(s.hearts).toBeLessThanOrEqual(MAX_HEARTS);
      if (s.phase === 'quiz' || s.phase === 'refill') expect(currentQuestion(s)).not.toBeNull();
    };
    for (const m of moves) {
      s = sessionReducer(s, m);
      check();
    }
    // Every question at most once more, plus the cards and a full refill round each time.
    const budget = 1000;
    let steps = 0;
    while (s.phase !== 'results' && steps++ < budget) {
      s = sessionReducer(s, finish(s));
      check();
    }
    expect(s.phase).toBe('results');
    const rightInLesson = s.answers
      .filter((a) => a.source === 'lesson' && a.correct)
      .map((a) => a.question.id)
      .sort();
    expect(rightInLesson).toEqual([...ids].sort());
  },
);
