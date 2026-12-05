import { describe, expect, it } from 'vitest';
import {
  INTERVAL_NAMES,
  interval,
  intervalBetween,
  invert,
  isTritone,
  transposeBy,
} from './intervals';
import { formatNote, parseNote } from './notes';

// The 13 named intervals from m2 to P8, with the tritone spelled both ways (A4 and d5).
const table = [
  ['m2', 1, 'Db', 'G'],
  ['M2', 2, 'D', 'G#'],
  ['m3', 3, 'Eb', 'A'],
  ['M3', 4, 'E', 'A#'],
  ['P4', 5, 'F', 'B'],
  ['A4', 6, 'F#', 'B#'],
  ['d5', 6, 'Gb', 'C'],
  ['P5', 7, 'G', 'C#'],
  ['m6', 8, 'Ab', 'D'],
  ['M6', 9, 'A', 'D#'],
  ['m7', 10, 'Bb', 'E'],
  ['M7', 11, 'B', 'E#'],
  ['P8', 12, 'C', 'F#'],
] as const;

describe('interval names', () => {
  it('lists the 13 intervals from m2 to P8 in order', () => {
    expect(INTERVAL_NAMES).toEqual(table.map(([name]) => name));
  });

  it.each(table)('%s is %i semitones', (name, semitones) => {
    const iv = interval(name);
    expect(iv.name).toBe(name);
    expect(iv.semitones).toBe(semitones);
    expect(iv.number).toBe(Number(name.slice(1)));
    expect(iv.quality).toBe(name[0]);
  });

  it('parses other qualities and compound intervals', () => {
    expect(interval('P1')).toEqual({ name: 'P1', number: 1, quality: 'P', semitones: 0 });
    expect(interval('d4')).toEqual({ name: 'd4', number: 4, quality: 'd', semitones: 4 });
    expect(interval('A5')).toEqual({ name: 'A5', number: 5, quality: 'A', semitones: 8 });
    expect(interval('M9')).toEqual({ name: 'M9', number: 9, quality: 'M', semitones: 14 });
    expect(interval('dd7')).toEqual({ name: 'dd7', number: 7, quality: 'dd', semitones: 8 });
    expect(interval('AA4')).toEqual({ name: 'AA4', number: 4, quality: 'AA', semitones: 7 });
    expect(interval('P11').semitones).toBe(17);
  });

  it.each(['', 'M4', 'P3', 'm5', 'X3', 'M0', '3M', 'M', 'AAA4', 'M-3', 'm 3'])(
    'rejects %j',
    (name) => {
      expect(() => interval(name)).toThrow(/interval/i);
    },
  );

  it('flags the tritone', () => {
    expect(isTritone(interval('A4'))).toBe(true);
    expect(isTritone(interval('d5'))).toBe(true);
    expect(isTritone(interval('P5'))).toBe(false);
    expect(isTritone(interval('P4'))).toBe(false);
    expect(isTritone(interval('A11'))).toBe(true);
  });
});

describe('transposeBy and intervalBetween', () => {
  it.each(table)('from C: %s up is %s', (name, _semis, fromC) => {
    expect(transposeBy('C', name)).toBe(fromC);
    expect(transposeBy('C', interval(name))).toBe(fromC);
    if (name !== 'P8') expect(intervalBetween('C', fromC).name).toBe(name);
  });

  it.each(table)('from F#: %s up is %s', (name, _semis, _fromC, fromFs) => {
    expect(transposeBy('F#', name)).toBe(fromFs);
    if (name !== 'P8') expect(intervalBetween('F#', fromFs).name).toBe(name);
  });

  it.each(table)('with octaves: C4 and F#3 up a %s', (name, semitones, fromC, fromFs) => {
    const up = transposeBy(parseNote('C4'), name);
    expect(up.pc).toBe(fromC);
    expect(intervalBetween(parseNote('C4'), up)).toEqual(interval(name));
    const upFs = transposeBy(parseNote('F#3'), name);
    expect(upFs.pc).toBe(fromFs);
    expect(intervalBetween(parseNote('F#3'), upFs).semitones).toBe(semitones);
  });

  it('spells by letter, not by sound', () => {
    expect(intervalBetween('C', 'E').name).toBe('M3');
    expect(intervalBetween('C', 'Fb').name).toBe('d4');
    expect(intervalBetween('C', 'D#').name).toBe('A2');
    expect(intervalBetween('C', 'Eb').name).toBe('m3');
    expect(intervalBetween('B', 'F').name).toBe('d5');
    expect(intervalBetween('F', 'B').name).toBe('A4');
  });

  it('pitch classes give the ascending simple interval', () => {
    expect(intervalBetween('E', 'C').name).toBe('m6');
    expect(intervalBetween('G', 'G').name).toBe('P1');
    expect(intervalBetween('A', 'G#').name).toBe('M7');
  });

  it('pitch classes never give a downward interval', () => {
    expect(intervalBetween('C', 'Cb')).toEqual(interval('d8'));
    expect(intervalBetween('C#', 'C')).toEqual(interval('d8'));
    expect(intervalBetween('C#', 'C').semitones).toBe(11);
    expect(intervalBetween('B#', 'C').name).toBe('d2');
    expect(intervalBetween('C', 'C#').name).toBe('A1');
  });

  it('notes give the real distance, compound included', () => {
    expect(intervalBetween(parseNote('C4'), parseNote('C5')).name).toBe('P8');
    expect(intervalBetween(parseNote('C4'), parseNote('C4')).name).toBe('P1');
    expect(intervalBetween(parseNote('C4'), parseNote('D5')).name).toBe('M9');
    expect(intervalBetween(parseNote('B3'), parseNote('C4')).name).toBe('m2');
    expect(intervalBetween(parseNote('E2'), parseNote('E4')).semitones).toBe(24);
  });

  it('refuses a descending pair of notes', () => {
    expect(() => intervalBetween(parseNote('C5'), parseNote('C4'))).toThrow(/descending/i);
  });

  it('refuses a pitch class mixed with a note', () => {
    // @ts-expect-error: both sides must be the same kind
    expect(() => intervalBetween('C', parseNote('E4'))).toThrow(/same kind/i);
  });

  it('transposes notes across the octave line', () => {
    expect(formatNote(transposeBy(parseNote('B3'), 'm2'))).toBe('C4');
    expect(formatNote(transposeBy(parseNote('A4'), 'm3'))).toBe('C5');
    expect(formatNote(transposeBy(parseNote('C4'), 'M9'))).toBe('D5');
    expect(transposeBy('D', 'M9')).toBe('E');
  });

  it('refuses spellings past a double accidental', () => {
    expect(() => transposeBy('F##', 'A2')).toThrow(/spell/i);
    expect(() => transposeBy(parseNote('F##4'), 'A2')).toThrow(/spell/i);
    expect(transposeBy('F##', 'A4')).toBe('B##');
  });
});

describe('invert', () => {
  it.each([
    ['m2', 'M7'],
    ['M2', 'm7'],
    ['m3', 'M6'],
    ['M3', 'm6'],
    ['P4', 'P5'],
    ['A4', 'd5'],
    ['d5', 'A4'],
    ['P5', 'P4'],
    ['P8', 'P1'],
    ['P1', 'P8'],
    ['d4', 'A5'],
    ['AA4', 'dd5'],
  ])('%s inverts to %s', (name, expected) => {
    expect(invert(interval(name)).name).toBe(expected);
    expect(invert(name).name).toBe(expected);
  });

  it('refuses compound intervals', () => {
    expect(() => invert('M9')).toThrow(/simple/i);
  });
});
