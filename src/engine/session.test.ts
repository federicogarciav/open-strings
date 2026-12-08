import { describe, expect, it } from 'vitest';
import { TUNINGS } from '../theory';
import type { SrsItem } from '../storage';
import type { Question } from './generators';
import { createRng } from './rng';
import {
  MAX_HEARTS,
  REFILL_POOL_SIZE,
  RESUME_HEARTS,
  buildQuestions,
  buildRefillPool,
  createLessonSession,
  currentQuestion,
  quizProgress,
  sessionReducer,
  sessionSummary,
  startSession,
  type QuizSpec,
  type SessionEvent,
  type SessionState,
} from './session';

// docs/PLAN.md F7.1 and section 5: cards, then the quiz; a wrong answer costs a heart and goes to
// the back of the queue; at 0 hearts a refill round gives +1 per right answer and the lesson
// resumes at 3; the lesson ends when every question has been answered right once.

const mc = (n: number): Question => ({
  id: `q${n}`,
  type: 'multipleChoice',
  prompt: `Question ${n}`,
  payload: { options: ['a', 'b'] },
  answer: 0,
  difficulty: 1,
});
const refillQ = (n: number): Question => ({ ...mc(100 + n), id: `r${n}` });

function session(
  over: Partial<{ cardCount: number; questions: number; pool: number; hearts: number }> = {},
) {
  const { cardCount = 0, questions = 3, pool = 2, hearts = 5 } = over;
  return startSession({
    cardCount,
    questions: Array.from({ length: questions }, (_, i) => mc(i)),
    refillPool: Array.from({ length: pool }, (_, i) => refillQ(i)),
    hearts,
    startedAt: 1000,
  });
}

const run = (s: SessionState, ...events: SessionEvent[]) => events.reduce(sessionReducer, s);
let clock = 1000;
const answer = (correct: boolean, ms = 500): SessionEvent => {
  clock += 1000;
  return { type: 'answer', correct, ms, at: clock };
};
const cont: SessionEvent = { type: 'continue' };
/** Answer, then Continue. */
const step = (s: SessionState, correct: boolean) => run(s, answer(correct), cont);
const ids = (s: SessionState) => s.queue.map((e) => s.questions[e.index]!.id);
const currentId = (s: SessionState) => currentQuestion(s)?.question.id;

describe('rules', () => {
  it('uses the section 5 numbers', () => {
    expect(MAX_HEARTS).toBe(5);
    expect(RESUME_HEARTS).toBe(3);
    expect(REFILL_POOL_SIZE).toBe(5);
  });
});

describe('startSession', () => {
  it('starts on the first card with the whole quiz queued', () => {
    const s = session({ cardCount: 3 });
    expect(s.phase).toBe('cards');
    expect(s.cardIndex).toBe(0);
    expect(ids(s)).toEqual(['q0', 'q1', 'q2']);
    expect(s.hearts).toBe(5);
    expect(s.answers).toEqual([]);
    expect(s.pending).toBeNull();
    expect(s.finishedAt).toBeNull();
    expect(s.startedAt).toBe(1000);
    expect(currentQuestion(s)).toBeNull();
  });

  it('goes straight to the quiz when there are no cards', () => {
    expect(session({ cardCount: 0 }).phase).toBe('quiz');
  });

  it('starts out of hearts when there are none left', () => {
    expect(session({ cardCount: 0, hearts: 0 }).phase).toBe('outOfHearts');
  });

  it('keeps the hearts between 0 and 5', () => {
    expect(session({ hearts: -2 }).hearts).toBe(0);
    expect(session({ hearts: 9 }).hearts).toBe(5);
    expect(session({ hearts: 2.6 }).hearts).toBe(2);
  });

  it('refuses a lesson with no questions or no refill questions', () => {
    expect(() => session({ questions: 0 })).toThrow(/question/);
    expect(() => session({ pool: 0 })).toThrow(/refill/);
  });

  it('refuses a negative card count', () => {
    expect(() => session({ cardCount: -1 })).toThrow(/card/);
  });
});

describe('cards', () => {
  it('moves forward and back, never past the ends', () => {
    let s = session({ cardCount: 3 });
    s = run(s, { type: 'prevCard' });
    expect(s.cardIndex).toBe(0);
    s = run(s, { type: 'nextCard' }, { type: 'nextCard' });
    expect(s.cardIndex).toBe(2);
    expect(s.phase).toBe('cards');
    s = run(s, { type: 'prevCard' });
    expect(s.cardIndex).toBe(1);
  });

  it('starts the quiz after the last card', () => {
    const s = run(session({ cardCount: 2 }), { type: 'nextCard' }, { type: 'nextCard' });
    expect(s.phase).toBe('quiz');
    expect(currentQuestion(s)).toMatchObject({ source: 'lesson', question: { id: 'q0' } });
  });

  it('goes to the refill round instead when there are no hearts', () => {
    const s = run(session({ cardCount: 1, hearts: 0 }), { type: 'nextCard' });
    expect(s.phase).toBe('outOfHearts');
  });

  it('ignores answers while the cards show', () => {
    const s = session({ cardCount: 2 });
    expect(run(s, answer(true), cont)).toEqual(s);
  });

  it('ignores card moves once the quiz has started', () => {
    // From the last card: Back must not move the card index under the quiz.
    const s = run(session({ cardCount: 2 }), { type: 'nextCard' }, { type: 'nextCard' });
    expect(s.phase).toBe('quiz');
    expect(run(s, { type: 'nextCard' })).toBe(s);
    expect(run(s, { type: 'prevCard' })).toBe(s);
  });

  it('ignores card moves in the refill round and on the results', () => {
    let s = run(session({ cardCount: 0, hearts: 0 }), { type: 'startRefill' });
    expect(s.phase).toBe('refill');
    expect(run(s, { type: 'nextCard' })).toBe(s);
    s = session({ cardCount: 0, questions: 1 });
    s = step(s, true);
    expect(s.phase).toBe('results');
    expect(run(s, { type: 'nextCard' })).toBe(s);
    expect(run(s, { type: 'prevCard' })).toBe(s);
  });
});

describe('quiz', () => {
  it('a right answer takes the question off the queue', () => {
    const s = step(session(), true);
    expect(ids(s)).toEqual(['q1', 'q2']);
    expect(s.hearts).toBe(5);
  });

  it('a wrong answer costs a heart and re-queues the question at the end', () => {
    let s = step(session(), false);
    expect(ids(s)).toEqual(['q1', 'q2', 'q0']);
    expect(s.hearts).toBe(4);
    s = step(s, false);
    expect(ids(s)).toEqual(['q2', 'q0', 'q1']);
    s = step(s, true);
    expect(ids(s)).toEqual(['q0', 'q1']);
    expect(s.hearts).toBe(3);
  });

  it('counts the tries of a re-queued question so it starts fresh', () => {
    const first = currentQuestion(session())!.key;
    const s = step(step(step(step(session(), false), true), true), false);
    expect(currentId(s)).toBe('q0');
    expect(s.queue[0]!.tries).toBe(2);
    const again = currentQuestion(s)!.key;
    expect(again).not.toBe(first);
  });

  it('a lone question answered wrong comes straight back with a new key', () => {
    let s = session({ questions: 1 });
    const before = currentQuestion(s)!.key;
    s = step(s, false);
    expect(currentId(s)).toBe('q0');
    expect(currentQuestion(s)!.key).not.toBe(before);
  });

  it('keeps showing the question between Check and Continue', () => {
    const s = run(session(), answer(false));
    expect(s.pending).toEqual({ correct: false });
    expect(s.hearts).toBe(4);
    expect(currentId(s)).toBe('q0');
    expect(ids(s)).toEqual(['q0', 'q1', 'q2']);
  });

  it('takes one answer per question: a second Check before Continue is ignored', () => {
    const once = run(session(), answer(false));
    expect(run(once, answer(false))).toEqual(once);
  });

  it('ignores Continue before an answer', () => {
    const s = session();
    expect(run(s, cont)).toEqual(s);
  });

  it('logs each answer with its question, time and source', () => {
    const s = run(session(), { type: 'answer', correct: false, ms: 1234, at: 5000 });
    expect(s.answers).toEqual([
      { question: mc(0), correct: false, ms: 1234, at: 5000, source: 'lesson' },
    ]);
  });

  it('ends with the results once every question is answered right', () => {
    let s = session({ questions: 2 });
    s = step(s, true);
    s = run(s, { type: 'answer', correct: true, ms: 100, at: 9999 });
    expect(s.phase).toBe('quiz');
    s = run(s, cont);
    expect(s.phase).toBe('results');
    expect(s.finishedAt).toBe(9999);
    expect(currentQuestion(s)).toBeNull();
  });

  it('reports progress as the share of questions answered right', () => {
    let s = session({ questions: 4 });
    expect(quizProgress(s)).toBe(0);
    s = step(s, true);
    expect(quizProgress(s)).toBe(0.25);
    s = step(s, false);
    expect(quizProgress(s)).toBe(0.25);
    s = step(step(step(s, true), true), true);
    expect(quizProgress(s)).toBe(1);
  });
});

describe('hearts and the refill round', () => {
  const drain = (s: SessionState, n: number) => {
    for (let i = 0; i < n; i++) s = step(s, false);
    return s;
  };

  it('never go below 0', () => {
    let s = drain(session({ hearts: 1 }), 1);
    expect(s.hearts).toBe(0);
    expect(s.phase).toBe('outOfHearts');
    s = run(s, { type: 'startRefill' });
    s = drain(s, 4);
    expect(s.hearts).toBe(0);
  });

  it('at 0 hearts the quiz pauses for the refill round, after Continue', () => {
    let s = drain(session(), 4);
    s = run(s, answer(false));
    expect(s.hearts).toBe(0);
    expect(s.phase).toBe('quiz');
    s = run(s, cont);
    expect(s.phase).toBe('outOfHearts');
    expect(currentQuestion(s)).toBeNull();
    // Answers wait for the round to start.
    expect(run(s, answer(true))).toEqual(s);
    s = run(s, { type: 'startRefill' });
    expect(s.phase).toBe('refill');
    expect(currentQuestion(s)).toMatchObject({ source: 'refill', question: { id: 'r0' } });
  });

  it('startRefill does nothing outside the out-of-hearts screen', () => {
    const s = session();
    expect(run(s, { type: 'startRefill' })).toEqual(s);
  });

  it('+1 heart per right refill answer, resume at 3, where the lesson stopped', () => {
    let s = drain(session({ hearts: 2 }), 2);
    const queue = ids(s);
    s = run(s, { type: 'startRefill' });
    s = step(s, true);
    expect(s.hearts).toBe(1);
    expect(s.phase).toBe('refill');
    s = step(s, false);
    expect(s.hearts).toBe(1);
    s = step(s, true);
    expect(s.phase).toBe('refill');
    s = run(s, answer(true));
    expect(s.hearts).toBe(3);
    expect(s.phase).toBe('refill');
    s = run(s, cont);
    expect(s.phase).toBe('quiz');
    expect(ids(s)).toEqual(queue);
  });

  it('refill answers never cost a heart and never count for the lesson', () => {
    let s = drain(session({ hearts: 1 }), 1);
    s = run(s, { type: 'startRefill' });
    s = step(s, false);
    expect(s.hearts).toBe(0);
    expect(s.answers.at(-1)).toMatchObject({ source: 'refill', correct: false });
    expect(sessionSummary(s)).toMatchObject({ answered: 1, mistakes: 1 });
  });

  it('cycles through the refill questions, so a small pool never runs out', () => {
    let s = drain(session({ hearts: 1, pool: 2 }), 1);
    s = run(s, { type: 'startRefill' });
    const seen: string[] = [];
    for (let i = 0; i < 5; i++) {
      seen.push(currentId(s)!);
      s = step(s, false);
    }
    expect(seen).toEqual(['r0', 'r1', 'r0', 'r1', 'r0']);
  });

  it('gives each refill question a fresh key, even when the pool repeats', () => {
    let s = drain(session({ hearts: 1, pool: 1 }), 1);
    s = run(s, { type: 'startRefill' });
    const first = currentQuestion(s)!.key;
    s = step(s, false);
    expect(currentId(s)).toBe('r0');
    expect(currentQuestion(s)!.key).not.toBe(first);
  });

  it('never lets hearts go above 5', () => {
    // Out of hearts with 0, then the refill stops at 3: the cap is checked on the reducer itself.
    const s: SessionState = { ...session(), phase: 'refill', hearts: 5 };
    expect(run(s, answer(true)).hearts).toBe(5);
  });

  it('a lesson started at 0 hearts is still completable', () => {
    let s = session({ cardCount: 0, hearts: 0, pool: 1, questions: 2 });
    s = run(s, { type: 'startRefill' });
    for (let i = 0; i < RESUME_HEARTS; i++) s = step(s, true);
    expect(s.phase).toBe('quiz');
    s = step(step(s, true), true);
    expect(s.phase).toBe('results');
  });
});

describe('sessionSummary', () => {
  it('counts lesson answers only: accuracy, mistakes and time', () => {
    let s = session({ questions: 2, hearts: 1, cardCount: 0 });
    s = run(s, { type: 'answer', correct: false, ms: 10, at: 2000 }, cont);
    s = run(s, { type: 'startRefill' });
    for (let i = 0; i < 3; i++) s = step(s, true);
    s = run(s, { type: 'answer', correct: true, ms: 10, at: 3000 }, cont);
    s = run(s, { type: 'answer', correct: true, ms: 10, at: 61_000 }, cont);
    expect(s.phase).toBe('results');
    expect(sessionSummary(s)).toEqual({
      answered: 3,
      correct: 2,
      mistakes: 1,
      accuracy: 2 / 3,
      ms: 60_000,
    });
  });

  it('is zero before anything is answered', () => {
    expect(sessionSummary(session())).toEqual({
      answered: 0,
      correct: 0,
      mistakes: 0,
      accuracy: 0,
      ms: 0,
    });
  });

  it('a clean run is 100%', () => {
    let s = session({ questions: 2 });
    s = step(step(s, true), true);
    expect(sessionSummary(s)).toMatchObject({ accuracy: 1, mistakes: 0, answered: 2 });
  });
});

describe('building the questions', () => {
  const quiz: QuizSpec[] = [
    {
      type: 'generated',
      generator: 'nameNote',
      params: { strings: [6], frets: [0, 5], naturalsOnly: true },
      count: 2,
    },
    {
      type: 'static',
      question: {
        kind: 'multipleChoice',
        prompt: 'How many letters are in the musical alphabet?',
        options: ['7', '12', '5'],
        answer: 0,
      },
    },
    {
      type: 'generated',
      generator: 'findNote',
      params: { strings: [6], frets: [0, 5], naturalsOnly: true },
      count: 1,
    },
  ];

  it('expands each spec by its count, in order', () => {
    const qs = buildQuestions(quiz, TUNINGS.standard, createRng(1));
    expect(qs.map((q) => q.type)).toEqual(['nameNote', 'nameNote', 'multipleChoice', 'findNote']);
    expect(qs.every((q) => q.difficulty === 1)).toBe(true);
  });

  it('turns a static question into a multipleChoice with the right answer', () => {
    const q = buildQuestions(quiz, TUNINGS.standard, createRng(1))[2]!;
    expect(q.type).toBe('multipleChoice');
    expect(q.prompt).toBe('How many letters are in the musical alphabet?');
    if (q.type !== 'multipleChoice') throw new Error('not multipleChoice');
    expect(q.payload.options[q.answer]).toBe('7');
  });

  it('is deterministic for a seed and follows the tuning', () => {
    const a = buildQuestions(quiz, TUNINGS.standard, createRng(7));
    expect(buildQuestions(quiz, TUNINGS.standard, createRng(7))).toEqual(a);
    const dropD = buildQuestions(quiz, TUNINGS.dropD, createRng(7));
    expect(dropD[3]!.id).not.toBe(a[3]!.id);
  });

  describe('no fact asked twice', () => {
    /** What a question asks about: its SRS fact, or its prompt when it has none. */
    const fact = (q: Question) => q.srsItemId ?? q.prompt;
    const lowString = (count: number, frets: [number, number] = [0, 5]): QuizSpec => ({
      type: 'generated',
      generator: 'nameNote',
      params: { strings: [6], frets, naturalsOnly: false, oneString: false },
      count,
    });

    it('draws again rather than repeat a fact, while the pool has room', () => {
      // Six cells on string 6, frets 0 to 5, and six questions: every cell once.
      for (let seed = 0; seed < 200; seed++) {
        const qs = buildQuestions([lowString(6)], TUNINGS.standard, createRng(seed));
        expect(new Set(qs.map(fact)).size, `seed ${seed}`).toBe(6);
      }
    });

    it('counts facts across specs too', () => {
      for (let seed = 0; seed < 200; seed++) {
        const qs = buildQuestions([lowString(3), lowString(3)], TUNINGS.standard, createRng(seed));
        expect(new Set(qs.map(fact)).size, `seed ${seed}`).toBe(6);
      }
    });

    it('asks a fact again when the pool runs out, keeping the count', () => {
      // One cell, three questions.
      const qs = buildQuestions([lowString(3, [0, 0])], TUNINGS.standard, createRng(1));
      expect(qs).toHaveLength(3);
      expect(new Set(qs.map(fact)).size).toBe(1);
    });

    it('once the facts run out, still asks a question the quiz has not had', () => {
      // Every question is the fact interval:P5, and there are four roots to ask it from.
      const fifths: QuizSpec = {
        type: 'generated',
        generator: 'buildInterval',
        params: { intervals: ['P5'], strings: [6, 5], frets: [3, 8], crossing: 'avoid' },
        count: 4,
      };
      for (let seed = 0; seed < 20; seed++) {
        const qs = buildQuestions([fifths], TUNINGS.standard, createRng(seed));
        expect(new Set(qs.map(fact)).size, `seed ${seed}`).toBe(1);
        expect(new Set(qs.map((q) => q.id)).size, `seed ${seed}`).toBe(4);
      }
    });

    // What the player gets: ids also carry the option order and the spec's window.
    const onScreen = (q: Question) =>
      JSON.stringify([q.prompt, (q.payload as { board?: { shown: unknown } }).board?.shown]);
    const fifth = (
      generator: 'buildInterval' | 'nameInterval',
      frets: [number, number],
      count: number,
    ): QuizSpec => ({
      type: 'generated',
      generator,
      params: { intervals: ['P5'], strings: [6, 5], frets, crossing: 'avoid' },
      count,
    });

    it('does not count the same dots with the options reshuffled as a new question', () => {
      // Four pairs of dots to name.
      for (let seed = 0; seed < 20; seed++) {
        const qs = buildQuestions(
          [fifth('nameInterval', [3, 8], 4)],
          TUNINGS.standard,
          createRng(seed),
        );
        expect(new Set(qs.map(onScreen)).size, `seed ${seed}`).toBe(4);
      }
    });

    it('does not ask the same root again from an overlapping window', () => {
      // The first window has one of the second window's four roots.
      const quiz = [fifth('buildInterval', [3, 5], 1), fifth('buildInterval', [3, 8], 3)];
      for (let seed = 0; seed < 20; seed++) {
        const qs = buildQuestions(quiz, TUNINGS.standard, createRng(seed));
        expect(new Set(qs.map(onScreen)).size, `seed ${seed}`).toBe(4);
      }
    });

    it('repeats a question when there is only one to ask, keeping the count', () => {
      const only: QuizSpec = {
        type: 'generated',
        generator: 'buildInterval',
        params: { intervals: ['M3'], strings: [3, 2], frets: [5, 5], crossing: 'any' },
        count: 3,
      };
      const qs = buildQuestions([only], TUNINGS.standard, createRng(1));
      expect(qs).toHaveLength(3);
      expect(new Set(qs.map((q) => q.id)).size).toBe(1);
    });

    it('tells facts apart by prompt when there is no SRS item', () => {
      const letters: QuizSpec = {
        type: 'generated',
        generator: 'alphabetStep',
        params: { mode: 'letters', steps: [1, 1], direction: 'up' },
        count: 7,
      };
      for (let seed = 0; seed < 200; seed++) {
        const qs = buildQuestions([letters], TUNINGS.standard, createRng(seed));
        expect(qs.every((q) => q.srsItemId === undefined)).toBe(true);
        expect(new Set(qs.map(fact)).size, `seed ${seed}`).toBe(7);
      }
    });
  });

  it('passes the difficulty to the generators', () => {
    const qs = buildQuestions(quiz, TUNINGS.standard, createRng(1), 3);
    expect(qs.every((q) => q.difficulty === 3)).toBe(true);
  });

  it('a refill pool takes one easy question per spec, round the lesson, up to the size', () => {
    const pool = buildRefillPool(quiz, TUNINGS.standard, createRng(2));
    expect(pool).toHaveLength(REFILL_POOL_SIZE);
    expect(pool.map((q) => q.type)).toEqual([
      'nameNote',
      'multipleChoice',
      'findNote',
      'nameNote',
      'multipleChoice',
    ]);
    expect(pool.every((q) => q.difficulty === 1)).toBe(true);
    expect(buildRefillPool(quiz, TUNINGS.standard, createRng(2), 2)).toHaveLength(2);
  });

  it('refuses an empty quiz', () => {
    expect(() => buildRefillPool([], TUNINGS.standard, createRng(1))).toThrow(/quiz/);
  });

  it('createLessonSession builds the questions and pool from a seed', () => {
    const opts = {
      quiz,
      tuning: TUNINGS.standard,
      seed: 42,
      hearts: 4,
      cardCount: 2,
      startedAt: 77,
    };
    const s = createLessonSession(opts);
    expect(s).toEqual(createLessonSession(opts));
    expect(s.questions).toHaveLength(4);
    expect(s.refillPool).toHaveLength(REFILL_POOL_SIZE);
    expect(s.hearts).toBe(4);
    expect(s.cardCount).toBe(2);
    expect(s.startedAt).toBe(77);
    expect(s.phase).toBe('cards');
    expect(createLessonSession({ ...opts, seed: 43 }).questions).not.toEqual(s.questions);
  });
});

describe('the refill round draws from SRS (F12.3)', () => {
  const lessonQuiz: QuizSpec[] = [
    { type: 'generated', generator: 'nameNote', params: { strings: [6], frets: [0, 3] }, count: 2 },
  ];
  const at = '2026-12-01T10:00:00.000Z';
  const srs = (id: string, kind: SrsItem['kind'], box: SrsItem['box'], correct = 2): SrsItem => ({
    id,
    kind,
    box,
    due: at,
    seen: 3,
    correct,
    lastAt: at,
    updatedAt: at,
  });
  const items = [
    srs('interval:P5', 'interval', 4),
    srs('note:standard:s5f2', 'note', 3),
    srs('note:facgce:s5f2', 'note', 5), // another tuning
    srs('interval:M3', 'interval', 0), // not learned yet
  ];

  it('asks the strongest items first, then fills up from the lesson', () => {
    const pool = buildRefillPool(lessonQuiz, TUNINGS.standard, createRng(2), 5, items);
    expect(pool).toHaveLength(5);
    expect(pool.slice(0, 2).map((q) => q.srsItemId)).toEqual(['interval:P5', 'note:standard:s5f2']);
    expect(pool.slice(2).every((q) => q.type === 'nameNote' && q.difficulty === 1)).toBe(true);
  });

  it('asks the SRS items at the easiest level', () => {
    const pool = buildRefillPool(lessonQuiz, TUNINGS.standard, createRng(2), 5, items);
    expect(pool.slice(0, 2).map((q) => [q.srsItemId, q.difficulty])).toEqual([
      ['interval:P5', 1],
      ['note:standard:s5f2', 1],
    ]);
  });

  it('needs no lesson questions when there are items enough', () => {
    const many = Array.from({ length: 6 }, (_, i) => srs(`note:standard:s4f${i}`, 'note', 2));
    const pool = buildRefillPool(lessonQuiz, TUNINGS.standard, createRng(2), 5, many);
    expect(pool).toHaveLength(5);
    expect(pool.every((q) => q.srsItemId?.startsWith('note:standard:s4f'))).toBe(true);
  });

  it('gives the place of an item it cannot ask to a lesson question', () => {
    // Reads as an id, but no scale can be spelled from Cbb, so no question comes of it.
    const odd = [
      srs('scaleDegree:Cbb:locrian:b5', 'scaleDegree', 5),
      srs('interval:P5', 'interval', 4),
    ];
    const pool = buildRefillPool(lessonQuiz, TUNINGS.standard, createRng(2), 5, odd);
    expect(pool).toHaveLength(5);
    expect(pool[0]!.srsItemId).toBe('interval:P5');
    expect(pool.slice(1).every((q) => q.type === 'nameNote' && q.difficulty === 1)).toBe(true);
  });

  it('is the lesson pool as before with no items', () => {
    expect(buildRefillPool(lessonQuiz, TUNINGS.standard, createRng(2), 5, [])).toEqual(
      buildRefillPool(lessonQuiz, TUNINGS.standard, createRng(2), 5),
    );
  });

  it('still needs a quiz, even with items', () => {
    expect(() => buildRefillPool([], TUNINGS.standard, createRng(1), 5, items)).toThrow(/quiz/);
  });

  it('createLessonSession hands the items to the refill pool', () => {
    const s = createLessonSession({
      quiz: lessonQuiz,
      tuning: TUNINGS.standard,
      seed: 42,
      hearts: 0,
      cardCount: 0,
      startedAt: 0,
      srsItems: items,
    });
    expect(s.refillPool[0]!.srsItemId).toBe('interval:P5');
  });
});
