import { describe, expect, it } from 'vitest';
import {
  alterationOf,
  areEnharmonic,
  chroma,
  comparePitchClasses,
  formatNote,
  isPitchClass,
  letterOf,
  midi,
  noteFromMidi,
  noteWithPc,
  parseNote,
  parsePitchClass,
  samePitchClass,
  transpose,
} from './notes';
import type { Note } from './types';

const n = (s: string): Note => parseNote(s);

describe('parseNote / formatNote', () => {
  it.each([
    ['F#3', { pc: 'F#', octave: 3 }],
    ['E2', { pc: 'E', octave: 2 }],
    ['Bb4', { pc: 'Bb', octave: 4 }],
    ['C-1', { pc: 'C', octave: -1 }],
    ['E#4', { pc: 'E#', octave: 4 }],
    ['F##2', { pc: 'F##', octave: 2 }],
    ['Dbb5', { pc: 'Dbb', octave: 5 }],
  ])('parses %s', (text, expected) => {
    expect(parseNote(text)).toEqual(expected);
  });

  it.each(['F#3', 'E2', 'Bb4', 'C-1', 'E#4', 'F##2', 'Dbb5'])('round-trips %s', (text) => {
    expect(formatNote(parseNote(text))).toBe(text);
  });

  it.each(['', 'H2', 'F#', 'C###4', 'Cx4', 'C4.5', 'C 4', '4C', 'c#3', ' C4', 'C4 '])(
    'rejects %j',
    (text) => {
      expect(() => parseNote(text)).toThrow(/note/i);
    },
  );
});

describe('pitch classes', () => {
  it.each(['C', 'C#', 'Db', 'E#', 'Fb', 'B#', 'Cb', 'F##', 'Bbb'])('accepts %s', (pc) => {
    expect(isPitchClass(pc)).toBe(true);
    expect(parsePitchClass(pc)).toBe(pc);
  });

  it.each(['', 'H', 'C###', 'c', 'C4', 'Cbbb', '#'])('rejects %j', (pc) => {
    expect(isPitchClass(pc)).toBe(false);
    expect(() => parsePitchClass(pc)).toThrow(/pitch class/i);
  });

  it.each([
    ['C', 0],
    ['C#', 1],
    ['Db', 1],
    ['D', 2],
    ['E', 4],
    ['Fb', 4],
    ['E#', 5],
    ['F', 5],
    ['G', 7],
    ['A', 9],
    ['Bb', 10],
    ['B', 11],
    ['Cb', 11],
    ['B#', 0],
    ['F##', 7],
    ['Dbb', 0],
  ] as const)('chroma of %s is %i', (pc, expected) => {
    expect(chroma(pc)).toBe(expected);
  });

  it('splits letter and alteration', () => {
    expect(letterOf('F##')).toBe('F');
    expect(alterationOf('F##')).toBe(2);
    expect(alterationOf('Bb')).toBe(-1);
    expect(alterationOf('Bbb')).toBe(-2);
    expect(alterationOf('G#')).toBe(1);
    expect(alterationOf('G')).toBe(0);
  });

  it('compares by chroma for sorting', () => {
    expect(comparePitchClasses('C', 'D')).toBeLessThan(0);
    expect(comparePitchClasses('B', 'C')).toBeGreaterThan(0);
    expect(comparePitchClasses('C#', 'Db')).toBe(0);
    expect(['B', 'Eb', 'C', 'F#'].map(parsePitchClass).sort(comparePitchClasses)).toEqual([
      'C',
      'Eb',
      'F#',
      'B',
    ]);
  });
});

describe('midi', () => {
  it.each([
    ['E2', 40],
    ['A4', 69],
    ['C6', 84],
    ['C4', 60],
    ['C-1', 0],
    ['B#3', 60],
    ['Cb4', 59],
    ['E#4', 65],
    ['G9', 127],
  ])('%s is %i', (text, expected) => {
    expect(midi(n(text))).toBe(expected);
  });

  it.each([
    [40, 'sharps', 'E2'],
    [61, 'sharps', 'C#4'],
    [61, 'flats', 'Db4'],
    [70, 'sharps', 'A#4'],
    [70, 'flats', 'Bb4'],
    [59, 'flats', 'B3'],
    [60, 'flats', 'C4'],
    [0, 'sharps', 'C-1'],
  ] as const)('noteFromMidi(%i, %s) is %s', (m, acc, expected) => {
    expect(formatNote(noteFromMidi(m, acc))).toBe(expected);
  });

  it('noteFromMidi defaults to sharps', () => {
    expect(formatNote(noteFromMidi(66))).toBe('F#4');
  });

  it('noteFromMidi rejects non-integers', () => {
    expect(() => noteFromMidi(60.5)).toThrow(/midi/i);
  });

  it.each([
    [60, 'B#', 'B#3'],
    [59, 'Cb', 'Cb4'],
    [65, 'E#', 'E#4'],
    [64, 'Fb', 'Fb4'],
    [43, 'F##', 'F##2'],
    [61, 'Db', 'Db4'],
  ] as const)('noteWithPc(%i, %s) is %s', (m, pc, expected) => {
    expect(formatNote(noteWithPc(m, pc))).toBe(expected);
    expect(midi(noteWithPc(m, pc))).toBe(m);
  });

  it('noteWithPc refuses a pitch class that is not that midi note', () => {
    expect(() => noteWithPc(60, 'C#')).toThrow(/C#/);
  });
});

describe('transpose', () => {
  it.each([
    ['E2', 5, 'sharps', 'A2'],
    ['E2', 1, 'sharps', 'F2'],
    ['E2', 2, 'sharps', 'F#2'],
    ['E2', 2, 'flats', 'Gb2'],
    ['C4', -1, 'sharps', 'B3'],
    ['A4', 3, 'sharps', 'C5'],
    ['Db4', 0, 'sharps', 'Db4'],
  ] as const)('%s + %i (%s) is %s', (text, semis, acc, expected) => {
    expect(formatNote(transpose(n(text), semis, acc))).toBe(expected);
  });

  it('defaults to sharps', () => {
    expect(formatNote(transpose(n('C4'), 1))).toBe('C#4');
  });

  it('keeps the spelling when moving whole octaves', () => {
    expect(formatNote(transpose(n('E#3'), 12))).toBe('E#4');
    expect(formatNote(transpose(n('Db4'), -24))).toBe('Db2');
    expect(formatNote(transpose(n('Cb4'), 12, 'sharps'))).toBe('Cb5');
  });

  it('respells other moves, so a round trip can change the spelling', () => {
    expect(formatNote(transpose(transpose(n('E#3'), 1), -1))).toBe('F3');
  });
});

describe('enharmonic equivalence', () => {
  it.each([
    ['C#', 'Db'],
    ['E#', 'F'],
    ['B#', 'C'],
    ['Fb', 'E'],
    ['F##', 'G'],
    ['C', 'C'],
  ] as const)('%s = %s', (a, b) => {
    expect(areEnharmonic(a, b)).toBe(true);
    expect(samePitchClass(a, b)).toBe(true);
  });

  it.each([
    ['C', 'C#'],
    ['E', 'F'],
    ['B', 'C'],
  ] as const)('%s != %s', (a, b) => {
    expect(areEnharmonic(a, b)).toBe(false);
    expect(samePitchClass(a, b)).toBe(false);
  });

  it('compares notes by pitch, not just pitch class', () => {
    expect(areEnharmonic(n('C#4'), n('Db4'))).toBe(true);
    expect(areEnharmonic(n('B#3'), n('C4'))).toBe(true);
    expect(areEnharmonic(n('C#4'), n('Db5'))).toBe(false);
  });

  it('compares a note with a pitch class by pitch class', () => {
    expect(areEnharmonic(n('C#4'), 'Db')).toBe(true);
    expect(areEnharmonic('Db', n('C#4'))).toBe(true);
    expect(areEnharmonic(n('C#4'), 'D')).toBe(false);
  });
});
