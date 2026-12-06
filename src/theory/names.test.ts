import { describe, expect, it } from 'vitest';
import { CHORD_QUALITIES } from './chords';
import { INTERVAL_NAMES } from './intervals';
import { LETTERS, chordName, intervalLongName, keyName, scaleName, stepLetter } from './names';
import { SCALE_IDS } from './scales';

describe('stepLetter', () => {
  it('lists the musical alphabet from C', () => {
    expect(LETTERS).toEqual(['C', 'D', 'E', 'F', 'G', 'A', 'B']);
  });

  it.each([
    ['C', 1, 'D'],
    ['G', 1, 'A'],
    ['B', 1, 'C'],
    ['F', 2, 'A'],
    ['A', 3, 'D'],
    ['C', -1, 'B'],
    ['A', -1, 'G'],
    ['D', -3, 'A'],
    ['E', 7, 'E'],
    ['E', 0, 'E'],
    ['G', 15, 'A'],
    ['G', -15, 'F'],
  ] as const)('%s stepped %i letters is %s', (letter, steps, expected) => {
    expect(stepLetter(letter, steps)).toBe(expected);
  });

  it('refuses a fractional step', () => {
    expect(() => stepLetter('C', 1.5)).toThrow(RangeError);
  });
});

describe('intervalLongName', () => {
  it.each([
    ['m2', 'minor 2nd'],
    ['M2', 'major 2nd'],
    ['m3', 'minor 3rd'],
    ['M3', 'major 3rd'],
    ['P4', 'perfect 4th'],
    ['A4', 'augmented 4th'],
    ['d5', 'diminished 5th'],
    ['P5', 'perfect 5th'],
    ['m6', 'minor 6th'],
    ['M6', 'major 6th'],
    ['m7', 'minor 7th'],
    ['M7', 'major 7th'],
    ['P8', 'octave'],
  ])('%s is a %s', (name, expected) => {
    expect(intervalLongName(name)).toBe(expected);
  });

  it('names every interval in INTERVAL_NAMES', () => {
    for (const name of INTERVAL_NAMES) expect(intervalLongName(name)).not.toBe('');
  });

  it('refuses names it does not know', () => {
    expect(() => intervalLongName('M9')).toThrow(/M9/);
  });
});

describe('chordName', () => {
  it.each([
    ['G', '5', 'G5 power chord'],
    ['C', 'maj', 'C major'],
    ['A', 'min', 'A minor'],
    ['B', 'dim', 'B diminished'],
    ['C', 'aug', 'C augmented'],
    ['D', 'sus2', 'Dsus2'],
    ['D', 'sus4', 'Dsus4'],
    ['F', 'maj7', 'F major 7th'],
    ['E', 'min7', 'E minor 7th'],
    ['G', '7', 'G7'],
    ['C', 'add9', 'Cadd9'],
    ['B', 'm7b5', 'B half-diminished (Bm7b5)'],
  ] as const)('%s %s reads "%s"', (root, quality, expected) => {
    expect(chordName(root, quality)).toBe(expected);
  });

  it('names every quality', () => {
    for (const q of CHORD_QUALITIES) expect(chordName('C', q)).toMatch(/^C/);
  });
});

describe('scaleName', () => {
  it.each([
    ['major', 'major'],
    ['naturalMinor', 'natural minor'],
    ['minorPent', 'minor pentatonic'],
    ['majorPent', 'major pentatonic'],
    ['blues', 'blues'],
    ['harmonicMinor', 'harmonic minor'],
    ['dorian', 'Dorian'],
    ['phrygian', 'Phrygian'],
    ['lydian', 'Lydian'],
    ['mixolydian', 'Mixolydian'],
    ['locrian', 'Locrian'],
  ] as const)('%s reads "%s"', (id, expected) => {
    expect(scaleName(id)).toBe(expected);
  });

  it('names every scale', () => {
    const names = SCALE_IDS.map(scaleName);
    expect(names).toHaveLength(11);
    for (const n of names) expect(n.trim()).not.toBe('');
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('keyName', () => {
  it('reads tonic then mode', () => {
    expect(keyName({ tonic: 'G', mode: 'major' })).toBe('G major');
    expect(keyName({ tonic: 'F#', mode: 'minor' })).toBe('F# minor');
  });
});
