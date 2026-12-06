import { describe, expect, it } from 'vitest';
import { createRng, generateQuestion } from '../engine';
import { TUNINGS } from '../theory';
import { canCheck, checkAnswer, emptyResponse, type Response } from './check';
import type { Question } from '../engine';

const std = TUNINGS.standard;
const q = (id: Parameters<typeof generateQuestion>[0], params: Record<string, unknown>, seed = 1) =>
  generateQuestion(id, params, std, createRng(seed), 3);

/** Every E on strings 6 and 1, frets 0 to 12: four spots. */
const findE = (): Question => {
  for (let seed = 1; ; seed++) {
    const x = q(
      'findNote',
      { strings: [1, 6], frets: [0, 12], oneString: false, naturalsOnly: true },
      seed,
    );
    if (x.prompt.startsWith('Tap every E ')) return x;
  }
};

describe('checkAnswer: tap every (mode all)', () => {
  it('is right only with every answer spot and nothing else, in any order', () => {
    const find = findE();
    const answer = find.answer as { string: number; fret: number }[];
    expect(answer).toHaveLength(4);
    expect(checkAnswer(find, { kind: 'tap', positions: [...answer].reverse() })).toBe(true);
  });

  it('does not count a partial answer as right', () => {
    const find = findE();
    const answer = find.answer as { string: number; fret: number }[];
    expect(checkAnswer(find, { kind: 'tap', positions: answer.slice(0, 3) })).toBe(false);
  });

  it('does not count every right spot plus a wrong one as right', () => {
    const find = findE();
    const answer = find.answer as { string: number; fret: number }[];
    const extra = { string: 6, fret: 1 };
    expect(checkAnswer(find, { kind: 'tap', positions: [...answer, extra] })).toBe(false);
  });

  it('ignores a spot tapped twice', () => {
    const find = findE();
    const answer = find.answer as { string: number; fret: number }[];
    expect(checkAnswer(find, { kind: 'tap', positions: [...answer, answer[0]!] })).toBe(true);
  });
});

describe('checkAnswer: tap one (mode any)', () => {
  const build = q('buildInterval', { intervals: ['P5'], strings: [4, 5, 6], frets: [0, 12] });

  it('is right with any one answer spot', () => {
    for (const p of build.answer as { string: number; fret: number }[]) {
      expect(checkAnswer(build, { kind: 'tap', positions: [p] })).toBe(true);
    }
  });

  it('is wrong with a spot outside the answer, or with two spots', () => {
    const [first] = build.answer as { string: number; fret: number }[];
    expect(checkAnswer(build, { kind: 'tap', positions: [{ string: 1, fret: 0 }] })).toBe(false);
    expect(checkAnswer(build, { kind: 'tap', positions: [first!, { string: 1, fret: 0 }] })).toBe(
      false,
    );
    expect(checkAnswer(build, { kind: 'tap', positions: [] })).toBe(false);
  });
});

describe('checkAnswer: choice', () => {
  const name = q('nameNote', {});

  it('is right with the answer index only', () => {
    if (name.type !== 'nameNote') throw new Error(name.type);
    expect(checkAnswer(name, { kind: 'choice', index: name.answer })).toBe(true);
    expect(checkAnswer(name, { kind: 'choice', index: (name.answer + 1) % 4 })).toBe(false);
    expect(checkAnswer(name, { kind: 'choice', index: null })).toBe(false);
  });
});

describe('checkAnswer: spell a scale (order and spelling count)', () => {
  const scale = q('spellScale', { scales: ['major'], roots: ['F'], distractors: 1 });

  it('is right only in order, spelled as the scale spells it', () => {
    expect(scale.answer).toEqual(['F', 'G', 'A', 'Bb', 'C', 'D', 'E']);
    expect(checkAnswer(scale, { kind: 'chips', notes: ['F', 'G', 'A', 'Bb', 'C', 'D', 'E'] })).toBe(
      true,
    );
    expect(checkAnswer(scale, { kind: 'chips', notes: ['F', 'G', 'A', 'A#', 'C', 'D', 'E'] })).toBe(
      false,
    );
    expect(checkAnswer(scale, { kind: 'chips', notes: ['F', 'A', 'G', 'Bb', 'C', 'D', 'E'] })).toBe(
      false,
    );
    expect(checkAnswer(scale, { kind: 'chips', notes: ['F', 'G', 'A', 'Bb', 'C', 'D'] })).toBe(
      false,
    );
  });
});

describe('checkAnswer: spell a chord (any order, all of them)', () => {
  const chord = q('spellChord', { roots: ['A'], qualities: ['min'], distractors: 2 });

  it('is right with exactly the chord tones in any order', () => {
    expect(checkAnswer(chord, { kind: 'chips', notes: ['E', 'A', 'C'] })).toBe(true);
    expect(checkAnswer(chord, { kind: 'chips', notes: ['A', 'C'] })).toBe(false);
    expect(checkAnswer(chord, { kind: 'chips', notes: ['A', 'C#', 'E'] })).toBe(false);
    expect(checkAnswer(chord, { kind: 'chips', notes: ['A', 'C', 'E', 'G'] })).toBe(false);
  });
});

describe('response kinds', () => {
  it('starts each question type with an empty response of the right kind', () => {
    expect(emptyResponse(findE())).toEqual({ kind: 'tap', positions: [] });
    expect(emptyResponse(q('nameNote', {}))).toEqual({ kind: 'choice', index: null });
    expect(emptyResponse(q('spellChord', {}))).toEqual({ kind: 'chips', notes: [] });
    expect(emptyResponse(q('spellScale', {}))).toEqual({ kind: 'chips', notes: [] });
  });

  it('a response of the wrong kind is never right', () => {
    const name = q('nameNote', {});
    const wrongKind: Response = { kind: 'tap', positions: [] };
    expect(checkAnswer(name, wrongKind)).toBe(false);
    expect(checkAnswer(findE(), { kind: 'choice', index: 0 })).toBe(false);
    expect(checkAnswer(q('spellChord', {}), { kind: 'choice', index: 0 })).toBe(false);
  });

  it('lets the player check once there is something to check', () => {
    const find = findE();
    expect(canCheck(emptyResponse(find))).toBe(false);
    expect(canCheck({ kind: 'tap', positions: [{ string: 6, fret: 0 }] })).toBe(true);
    expect(canCheck({ kind: 'choice', index: null })).toBe(false);
    expect(canCheck({ kind: 'choice', index: 2 })).toBe(true);
    expect(canCheck({ kind: 'chips', notes: [] })).toBe(false);
    expect(canCheck({ kind: 'chips', notes: ['C'] })).toBe(true);
  });
});
