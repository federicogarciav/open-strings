import { describe, expect, it } from 'vitest';
import { TUNINGS } from '../../theory';
import { createRng } from '../rng';
import { GENERATORS, GENERATOR_IDS, generateQuestion, resolveParams } from './registry';
import { DIFFICULTIES, type GeneratorId, type QuestionType } from './types';

const standard = TUNINGS.standard;

describe('generator registry', () => {
  it('has the 15 generators the syllabus names', () => {
    expect([...GENERATOR_IDS].sort()).toEqual(
      [
        'findNote',
        'nameNote',
        'alphabetStep',
        'enharmonic',
        'findOctave',
        'buildInterval',
        'nameInterval',
        'completeScale',
        'spellScale',
        'scaleDegree',
        'spellChord',
        'keyQuestion',
        'keyFromNotes',
        'placeShape',
        'multipleChoice',
      ].sort(),
    );
    for (const id of GENERATOR_IDS) expect(GENERATORS[id].id).toBe(id);
  });

  it.each([
    ['findNote', 'findNote'],
    ['nameNote', 'nameNote'],
    ['alphabetStep', 'multipleChoice'],
    ['enharmonic', 'multipleChoice'],
    ['findOctave', 'findNote'],
  ] as [GeneratorId, QuestionType][])('%s makes %s questions', (id, type) => {
    expect(GENERATORS[id].produces).toBe(type);
    for (const d of DIFFICULTIES) {
      expect(generateQuestion(id, {}, standard, createRng(d), d).type).toBe(type);
    }
  });

  it('gives the same question for the same seed, and stamps the difficulty', () => {
    for (const id of [
      'findNote',
      'nameNote',
      'alphabetStep',
      'enharmonic',
      'findOctave',
    ] as const) {
      const a = generateQuestion(id, {}, standard, createRng(42), 3);
      const b = generateQuestion(id, {}, standard, createRng(42), 3);
      expect(a).toEqual(b);
      expect(a.difficulty).toBe(3);
    }
  });

  it('varies the question with the seed', () => {
    const prompts = new Set(
      Array.from(
        { length: 10 },
        (_, seed) => generateQuestion('findNote', {}, standard, createRng(seed), 4).prompt,
      ),
    );
    expect(prompts.size).toBeGreaterThan(3);
  });

  it('gives the same id to the same question and different ids to different ones', () => {
    const ids = new Map<string, string>();
    for (let seed = 0; seed < 40; seed++) {
      const q = generateQuestion('nameNote', {}, standard, createRng(seed), 4);
      const key = JSON.stringify([q.payload, q.answer]);
      const known = ids.get(q.id);
      if (known !== undefined) expect(known).toBe(key);
      ids.set(q.id, key);
    }
    expect(ids.size).toBeGreaterThan(5);
  });

  it('lets params override the difficulty defaults', () => {
    const params = resolveParams('findNote', { strings: [3], frets: [2, 4] }, 5);
    expect(params).toMatchObject({ strings: [3], frets: [2, 4], naturalsOnly: false });
  });

  it.each([
    ['an unknown key', { strngs: [6] }],
    ['a string that is not on a guitar', { strings: [7] }],
    ['string 0', { strings: [0] }],
    ['no strings', { strings: [] }],
    ['frets the wrong way round', { frets: [5, 2] }],
    ['frets past 24', { frets: [0, 25] }],
    ['a negative fret', { frets: [-1, 5] }],
    ['a fractional fret', { frets: [0, 4.5] }],
    ['a non-boolean naturalsOnly', { naturalsOnly: 'yes' }],
  ])('rejects %s', (_, params) => {
    expect(() => generateQuestion('findNote', params, standard, createRng(1), 1)).toThrow();
  });

  it('rejects an unknown generator id', () => {
    expect(() => generateQuestion('nope' as GeneratorId, {}, standard, createRng(1), 1)).toThrow(
      /nope/,
    );
  });
});
