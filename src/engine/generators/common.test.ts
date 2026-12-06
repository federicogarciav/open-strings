import { describe, expect, it } from 'vitest';
import { TUNINGS, formatNote } from '../../theory';
import { createRng } from '../rng';
import {
  ALL_STRINGS,
  NATURAL_NAMES,
  accidentalsSchema,
  arp,
  cellsIn,
  chord,
  compact,
  countRangeSchema,
  direction,
  fretsSchema,
  fretsText,
  isNatural,
  isNaturalChroma,
  noteNames,
  pitchClassSchema,
  posKey,
  sortStrings,
  spelledAt,
  stringsSchema,
  stringsText,
  timeLimitSchema,
  voice,
  withDistractors,
} from './common';
import {
  CHOICE_TYPES,
  QUESTION_TYPES,
  TAP_TYPES,
  isChoiceQuestion,
  isTapQuestion,
  type Question,
} from './types';

describe('params schemas', () => {
  it('strings are 1 to 6, at least one', () => {
    expect(stringsSchema.safeParse([1, 6]).success).toBe(true);
    expect(stringsSchema.safeParse([]).success).toBe(false);
    expect(stringsSchema.safeParse([0]).success).toBe(false);
    expect(stringsSchema.safeParse([7]).success).toBe(false);
    expect(stringsSchema.safeParse([2.5]).success).toBe(false);
  });

  it('frets are 0 to 24, low to high', () => {
    expect(fretsSchema.safeParse([0, 24]).success).toBe(true);
    expect(fretsSchema.safeParse([5, 5]).success).toBe(true);
    expect(fretsSchema.safeParse([6, 5]).success).toBe(false);
    expect(fretsSchema.safeParse([-1, 5]).success).toBe(false);
    expect(fretsSchema.safeParse([0, 25]).success).toBe(false);
  });

  it('pitch classes must be note names', () => {
    expect(pitchClassSchema.safeParse('F#').success).toBe(true);
    expect(pitchClassSchema.safeParse('Bb').success).toBe(true);
    expect(pitchClassSchema.safeParse('H').success).toBe(false);
    expect(pitchClassSchema.safeParse(3).success).toBe(false);
  });

  it('accidentals and time limits', () => {
    expect(accidentalsSchema.options).toEqual(['sharps', 'flats', 'auto']);
    expect(timeLimitSchema.safeParse(undefined).success).toBe(true);
    expect(timeLimitSchema.safeParse(5000).success).toBe(true);
    expect(timeLimitSchema.safeParse(0).success).toBe(false);
    expect(timeLimitSchema.safeParse(1.5).success).toBe(false);
  });

  it('count ranges stay inside their bounds, min first', () => {
    const range = countRangeSchema(1, 3);
    expect(range.safeParse([1, 3]).success).toBe(true);
    expect(range.safeParse([2, 2]).success).toBe(true);
    expect(range.safeParse([3, 1]).success).toBe(false);
    expect(range.safeParse([0, 2]).success).toBe(false);
    expect(range.safeParse([1, 4]).success).toBe(false);
  });
});

describe('the note window', () => {
  it('sorts strings high to low and drops repeats', () => {
    expect(sortStrings([6, 1, 3, 1])).toEqual([1, 3, 6]);
    expect(ALL_STRINGS).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('lists every cell on the strings between the frets', () => {
    expect(cellsIn([6, 5], [0, 1])).toEqual([
      { string: 6, fret: 0 },
      { string: 6, fret: 1 },
      { string: 5, fret: 0 },
      { string: 5, fret: 1 },
    ]);
    expect(cellsIn([1], [3, 3])).toEqual([{ string: 1, fret: 3 }]);
  });

  it('tells naturals apart', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].filter(isNaturalChroma)).toEqual([
      0, 2, 4, 5, 7, 9, 11,
    ]);
    expect(isNaturalChroma(12)).toBe(true);
    expect(isNaturalChroma(-1)).toBe(true);
    expect(isNatural('E')).toBe(true);
    expect(isNatural('Eb')).toBe(false);
    expect(NATURAL_NAMES).toEqual(['C', 'D', 'E', 'F', 'G', 'A', 'B']);
  });

  it('spells the 12 names one way', () => {
    expect(noteNames('sharps')).toEqual([
      'C',
      'C#',
      'D',
      'D#',
      'E',
      'F',
      'F#',
      'G',
      'G#',
      'A',
      'A#',
      'B',
    ]);
    expect(noteNames('flats')).toEqual([
      'C',
      'Db',
      'D',
      'Eb',
      'E',
      'F',
      'Gb',
      'G',
      'Ab',
      'A',
      'Bb',
      'B',
    ]);
  });

  it('spells the note at a cell as asked', () => {
    const t = TUNINGS.standard;
    expect(formatNote(spelledAt(t, { string: 6, fret: 1 }, 'F'))).toBe('F2');
    expect(formatNote(spelledAt(t, { string: 6, fret: 0 }, 'Fb'))).toBe('Fb2');
    expect(formatNote(spelledAt(t, { string: 2, fret: 1 }, 'B#'))).toBe('B#3');
  });
});

describe('prompt text', () => {
  it('names strings low first', () => {
    expect(stringsText([6])).toBe('string 6');
    expect(stringsText([5, 6])).toBe('strings 6 and 5');
    expect(stringsText([2, 4, 3])).toBe('strings 4, 3 and 2');
    expect(stringsText(ALL_STRINGS)).toBe('every string');
  });

  it('names a fret window', () => {
    expect(fretsText([0, 12])).toBe('frets 0–12');
  });

  it('keys a cell', () => {
    expect(posKey({ string: 6, fret: 5 })).toBe('s6f5');
  });
});

describe('withDistractors', () => {
  it('keeps the right option and fills from the pool with no two alike', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const { options, answer } = withDistractors(
        createRng(seed),
        'C#',
        ['Db', 'D', 'D', 'E', 'F', 'Gb'],
        (n) => (n === 'Db' ? 'C#' : n),
      );
      expect(options).toHaveLength(4);
      expect(options[answer]).toBe('C#');
      expect(options).not.toContain('Db');
      expect(new Set(options).size).toBe(4);
    }
  });

  it('gives fewer options when the pool runs short, and honours count', () => {
    const short = withDistractors(createRng(1), 1, [1, 2]);
    expect(short.options.sort()).toEqual([1, 2]);
    const six = withDistractors(createRng(1), 0, [1, 2, 3, 4, 5, 6, 7], undefined, 6);
    expect(six.options).toHaveLength(6);
    expect(six.options[six.answer]).toBe(0);
  });

  it('shuffles where the right option lands', () => {
    const spots = new Set(
      Array.from(
        { length: 40 },
        (_, i) => withDistractors(createRng(i + 1), 'x', ['a', 'b', 'c']).answer,
      ),
    );
    expect(spots.size).toBe(4);
  });
});

describe('sound', () => {
  it('stacks notes upward from an octave', () => {
    expect(voice(['C', 'E', 'G'], 4).map(formatNote)).toEqual(['C4', 'E4', 'G4']);
    expect(voice(['B', 'D', 'F'], 3).map(formatNote)).toEqual(['B3', 'D4', 'F4']);
    expect(voice(['A', 'A'], 2).map(formatNote)).toEqual(['A2', 'A3']);
    // By pitch: the first note is the lowest at or above C of the octave. Cb4 sounds as B3,
    // under C4, so it goes up to Cb5; B#3 sounds as C4, so B#3 is the one.
    expect(voice(['Cb'], 4).map(formatNote)).toEqual(['Cb5']);
    expect(voice(['B#'], 4).map(formatNote)).toEqual(['B#3']);
  });

  it('plays notes as an arpeggio or a chord', () => {
    const notes = voice(['E', 'B'], 2);
    expect(arp(notes)).toEqual({ notes: ['E2', 'B2'], mode: 'arp' });
    expect(chord(notes)).toEqual({ notes: ['E2', 'B2'], mode: 'chord' });
  });
});

describe('small helpers', () => {
  it('direction keeps up and down, and picks both ways for "both"', () => {
    expect(direction(createRng(1), 'up')).toBe('up');
    expect(direction(createRng(1), 'down')).toBe('down');
    const seen = new Set(Array.from({ length: 20 }, (_, i) => direction(createRng(i), 'both')));
    expect(seen).toEqual(new Set(['up', 'down']));
  });

  it('compact drops only undefined keys', () => {
    expect(compact({ a: 1, b: undefined, c: 0, d: null, e: '' })).toEqual({
      a: 1,
      c: 0,
      d: null,
      e: '',
    });
    expect(Object.keys(compact({ a: undefined }))).toEqual([]);
  });
});

describe('question kinds', () => {
  const as = (type: string) => ({ type }) as Question;

  it('every type is a tap, a choice, or a chip question, never two', () => {
    for (const type of QUESTION_TYPES) {
      const kinds = [
        isTapQuestion(as(type)),
        isChoiceQuestion(as(type)),
        type === 'spellScale' || type === 'spellChord',
      ];
      expect(kinds.filter(Boolean)).toHaveLength(1);
    }
    expect([...TAP_TYPES, ...CHOICE_TYPES]).toHaveLength(QUESTION_TYPES.length - 2);
  });

  it('sorts the types it names', () => {
    expect(isTapQuestion(as('placeShape'))).toBe(true);
    expect(isTapQuestion(as('nameNote'))).toBe(false);
    expect(isChoiceQuestion(as('keyQuestion'))).toBe(true);
    expect(isChoiceQuestion(as('spellChord'))).toBe(false);
  });
});
