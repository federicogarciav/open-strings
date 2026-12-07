import { describe, expect, it } from 'vitest';
import type { SrsItem } from '../storage';
import { TUNINGS } from '../theory';
import { findDrill } from './drills';
import {
  PRACTICE_SET_SIZE,
  XP_PER_CORRECT,
  createPractice,
  practiceProgress,
  practiceReducer,
  practiceSummary,
  recordSrsAnswer,
  type PracticeEvent,
  type PracticeState,
} from './practice';

const level = findDrill('nameNote')!.levels[0]!;
const start = (length: 'set' | 'endless', seed = 42) =>
  createPractice({ level, tuning: TUNINGS.standard, seed, length, startedAt: 1000 });

const apply = (s: PracticeState, ...events: PracticeEvent[]) => events.reduce(practiceReducer, s);
const answer = (correct: boolean, at = 2000): PracticeEvent => ({
  type: 'answer',
  correct,
  ms: 900,
  at,
});
const next = (at = 2100): PracticeEvent => ({ type: 'continue', at });
/** Answers the question on screen and moves on. */
const round = (s: PracticeState, correct: boolean, at = 2000) =>
  apply(s, answer(correct, at), next(at + 100));

describe('practice run', () => {
  it('starts on a question from the level, nothing answered, no hearts', () => {
    const s = start('set');
    expect(s.phase).toBe('question');
    expect(s.question.type).toBe('nameNote');
    expect(s.question.difficulty).toBe(1);
    expect(s.answers).toEqual([]);
    expect(s.pending).toBeNull();
    expect(s).not.toHaveProperty('hearts');
    expect(practiceProgress(s)).toBe(0);
  });

  it('asks the same questions for the same seed, others for another seed', () => {
    const ids = (seed: number) => {
      let s = start('endless', seed);
      const out = [s.question.id];
      for (let i = 0; i < 8; i++) {
        s = round(s, true);
        out.push(s.question.id);
      }
      return out;
    };
    expect(ids(7)).toEqual(ids(7));
    expect(ids(7)).not.toEqual(ids(8));
  });

  it('keeps the question on screen with its feedback until Continue', () => {
    const first = start('set');
    const s = apply(first, answer(false));
    expect(s.pending).toEqual({ correct: false });
    expect(s.question).toBe(first.question);
    expect(s.answers).toHaveLength(1);
    expect(s.answers[0]).toMatchObject({ correct: false, ms: 900, at: 2000 });
  });

  it('counts one answer per question: a second Check before Continue changes nothing', () => {
    const once = apply(start('set'), answer(true));
    expect(apply(once, answer(false))).toBe(once);
  });

  it('ignores Continue before an answer', () => {
    const s = start('set');
    expect(apply(s, next())).toBe(s);
  });

  it('a wrong answer moves on like a right one: no re-queue, no hearts', () => {
    const first = start('set');
    const s = round(first, false);
    expect(s.phase).toBe('question');
    expect(s.pending).toBeNull();
    expect(s.answers).toHaveLength(1);
    expect(s.question.id).not.toBe(first.question.id);
  });

  it(`ends a set after ${PRACTICE_SET_SIZE} answers`, () => {
    let s = start('set');
    for (let i = 0; i < PRACTICE_SET_SIZE - 1; i++) {
      s = round(s, i % 3 !== 0);
      expect(s.phase).toBe('question');
    }
    expect(practiceProgress(s)).toBe((PRACTICE_SET_SIZE - 1) / PRACTICE_SET_SIZE);
    s = apply(s, answer(true, 9000));
    expect(practiceProgress(s)).toBe(1);
    s = apply(s, next(9500));
    expect(s.phase).toBe('results');
    expect(s.finishedAt).toBe(9500);
    expect(s.answers).toHaveLength(PRACTICE_SET_SIZE);
  });

  it('never ends an endless run on its own', () => {
    let s = start('endless');
    for (let i = 0; i < PRACTICE_SET_SIZE * 2; i++) s = round(s, true);
    expect(s.phase).toBe('question');
    expect(s.answers).toHaveLength(PRACTICE_SET_SIZE * 2);
    expect(practiceProgress(s)).toBeNull();
  });

  it('ends anytime: mid-question, after feedback, and in a set too', () => {
    const fresh = apply(start('endless'), { type: 'end', at: 1500 });
    expect(fresh.phase).toBe('results');
    expect(fresh.finishedAt).toBe(1500);
    expect(fresh.answers).toEqual([]);

    const mid = apply(round(start('endless'), true), answer(false, 3000), {
      type: 'end',
      at: 3100,
    });
    expect(mid.phase).toBe('results');
    expect(mid.answers.map((a) => a.correct)).toEqual([true, false]);

    const set = apply(round(start('set'), true), { type: 'end', at: 2500 });
    expect(set.phase).toBe('results');
    expect(set.answers).toHaveLength(1);
  });

  it('does nothing more once the results are up', () => {
    const done = apply(start('endless'), { type: 'end', at: 1500 });
    for (const e of [answer(true), next(), { type: 'end', at: 9999 } as const]) {
      expect(apply(done, e)).toBe(done);
    }
  });

  it('plays a fixed-tuning level in the tuning it is given', () => {
    const dropD = findDrill('powerChords')!.levels[3]!;
    const s = createPractice({
      level: dropD,
      tuning: TUNINGS.dropD,
      seed: 1,
      length: 'set',
      startedAt: 0,
    });
    expect(s.question.type).toBe('placeShape');
    expect((s.question.payload as { board: { tuning: string } }).board.tuning).toBe('dropD');
  });
});

describe('practiceSummary', () => {
  it(`gives ${XP_PER_CORRECT} XP per right answer, the accuracy and the time`, () => {
    let s = start('endless');
    for (const correct of [true, false, true, true]) s = round(s, correct);
    s = apply(s, { type: 'end', at: 61_000 });
    expect(practiceSummary(s)).toEqual({
      answered: 4,
      correct: 3,
      accuracy: 0.75,
      xp: 3 * XP_PER_CORRECT,
      ms: 60_000,
    });
  });

  it('is all zeros when nothing was answered', () => {
    const s = apply(start('endless'), { type: 'end', at: 1000 });
    expect(practiceSummary(s)).toEqual({ answered: 0, correct: 0, accuracy: 0, xp: 0, ms: 0 });
  });

  it('times a run still going up to its last answer', () => {
    const s = apply(start('endless'), answer(true, 4000));
    expect(practiceSummary(s).ms).toBe(3000);
  });
});

describe('recordSrsAnswer', () => {
  const item: SrsItem = {
    id: 'note:standard:s6f5',
    kind: 'note',
    box: 2,
    due: '2026-12-10T00:00:00.000Z',
    seen: 4,
    correct: 3,
    lastAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  };
  const now = new Date('2026-12-07T18:00:00.000Z');

  it('counts a right answer', () => {
    expect(recordSrsAnswer(item, true, now)).toEqual({
      ...item,
      seen: 5,
      correct: 4,
      lastAt: '2026-12-07T18:00:00.000Z',
    });
  });

  it('counts a wrong answer as seen only', () => {
    expect(recordSrsAnswer(item, false, now)).toEqual({
      ...item,
      seen: 5,
      correct: 3,
      lastAt: '2026-12-07T18:00:00.000Z',
    });
  });

  it('leaves the box and due date to the scheduler', () => {
    const after = recordSrsAnswer(item, true, now);
    expect(after.box).toBe(item.box);
    expect(after.due).toBe(item.due);
  });
});
