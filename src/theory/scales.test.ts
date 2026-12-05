import { Scale } from 'tonal';
import { describe, expect, it } from 'vitest';
import { parseNote } from './notes';
import {
  SCALE_IDS,
  degreeLabel,
  degreeOf,
  scaleDegreeLabels,
  scaleFormula,
  scaleNotes,
} from './scales';
import { interval } from './intervals';
import type { PitchClass, ScaleId } from './types';

describe('scale spelling', () => {
  it.each([
    ['C', ['C', 'D', 'E', 'F', 'G', 'A', 'B']],
    ['G', ['G', 'A', 'B', 'C', 'D', 'E', 'F#']],
    ['D', ['D', 'E', 'F#', 'G', 'A', 'B', 'C#']],
    ['F', ['F', 'G', 'A', 'Bb', 'C', 'D', 'E']],
    ['Bb', ['Bb', 'C', 'D', 'Eb', 'F', 'G', 'A']],
  ] as const)('%s major', (root, expected) => {
    expect(scaleNotes(root, 'major')).toEqual(expected);
  });

  it('Bb major is never spelled with A#', () => {
    expect(scaleNotes('Bb', 'major')).not.toContain('A#');
  });

  it('A natural minor', () => {
    expect(scaleNotes('A', 'naturalMinor')).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
  });

  it('E phrygian', () => {
    expect(scaleNotes('E', 'phrygian')).toEqual(['E', 'F', 'G', 'A', 'B', 'C', 'D']);
  });

  it('A harmonic minor', () => {
    expect(scaleNotes('A', 'harmonicMinor')).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G#']);
  });

  it('pentatonics and blues', () => {
    expect(scaleNotes('A', 'minorPent')).toEqual(['A', 'C', 'D', 'E', 'G']);
    expect(scaleNotes('G', 'majorPent')).toEqual(['G', 'A', 'B', 'D', 'E']);
    expect(scaleNotes('E', 'blues')).toEqual(['E', 'G', 'A', 'Bb', 'B', 'D']);
  });

  it('modes', () => {
    expect(scaleNotes('D', 'dorian')).toEqual(['D', 'E', 'F', 'G', 'A', 'B', 'C']);
    expect(scaleNotes('F', 'lydian')).toEqual(['F', 'G', 'A', 'B', 'C', 'D', 'E']);
    expect(scaleNotes('G', 'mixolydian')).toEqual(['G', 'A', 'B', 'C', 'D', 'E', 'F']);
    expect(scaleNotes('B', 'locrian')).toEqual(['B', 'C', 'D', 'E', 'F', 'G', 'A']);
  });

  it('lists every ScaleId from section 4', () => {
    expect([...SCALE_IDS].sort()).toEqual(
      [
        'major',
        'naturalMinor',
        'minorPent',
        'majorPent',
        'blues',
        'harmonicMinor',
        'dorian',
        'phrygian',
        'lydian',
        'mixolydian',
        'locrian',
      ].sort(),
    );
  });
});

// Generated table: our own formulas against tonal's scale dictionary, every scale, every root.
const tonalName: Record<ScaleId, string> = {
  major: 'major',
  naturalMinor: 'aeolian',
  minorPent: 'minor pentatonic',
  majorPent: 'major pentatonic',
  blues: 'blues',
  harmonicMinor: 'harmonic minor',
  dorian: 'dorian',
  phrygian: 'phrygian',
  lydian: 'lydian',
  mixolydian: 'mixolydian',
  locrian: 'locrian',
};
// The 12 roots in both spellings where a black key has two names.
const roots: PitchClass[] = [
  'C',
  'C#',
  'Db',
  'D',
  'D#',
  'Eb',
  'E',
  'F',
  'F#',
  'Gb',
  'G',
  'G#',
  'Ab',
  'A',
  'A#',
  'Bb',
  'B',
];
const cases = SCALE_IDS.flatMap((id) => roots.map((root) => [root, id] as const));

describe('every scale for all 12 roots matches tonal', () => {
  it('covers every scale and root', () => {
    expect(cases).toHaveLength(SCALE_IDS.length * roots.length);
  });

  it.each(cases)('%s %s', (root, id) => {
    const expected = Scale.get(`${root} ${tonalName[id]}`).notes;
    expect(expected.length).toBeGreaterThan(0);
    expect(scaleNotes(root, id)).toEqual(expected);
  });
});

describe('degrees', () => {
  it.each([
    ['P1', '1'],
    ['m2', 'b2'],
    ['M2', '2'],
    ['m3', 'b3'],
    ['M3', '3'],
    ['P4', '4'],
    ['A4', '#4'],
    ['d5', 'b5'],
    ['P5', '5'],
    ['A5', '#5'],
    ['m6', 'b6'],
    ['M6', '6'],
    ['m7', 'b7'],
    ['M7', '7'],
    ['d7', 'bb7'],
    ['A2', '#2'],
    ['d4', 'b4'],
    ['M9', '9'],
    ['m9', 'b9'],
  ])('%s is labelled %s', (name, label) => {
    expect(degreeLabel(interval(name))).toBe(label);
  });

  it('labels each scale', () => {
    expect(scaleDegreeLabels('major')).toEqual(['1', '2', '3', '4', '5', '6', '7']);
    expect(scaleDegreeLabels('naturalMinor')).toEqual(['1', '2', 'b3', '4', '5', 'b6', 'b7']);
    expect(scaleDegreeLabels('minorPent')).toEqual(['1', 'b3', '4', '5', 'b7']);
    expect(scaleDegreeLabels('blues')).toEqual(['1', 'b3', '4', 'b5', '5', 'b7']);
    expect(scaleDegreeLabels('lydian')).toEqual(['1', '2', '3', '#4', '5', '6', '7']);
    expect(scaleDegreeLabels('harmonicMinor')).toEqual(['1', '2', 'b3', '4', '5', 'b6', '7']);
  });

  it('exposes the formula as interval names', () => {
    expect(scaleFormula('dorian')).toEqual(['P1', 'M2', 'm3', 'P4', 'P5', 'M6', 'm7']);
  });

  it('finds the degree of a note in a scale', () => {
    expect(degreeOf('G', 'C', 'major')).toEqual({ degree: 5, label: '5', pc: 'G' });
    expect(degreeOf('C', 'A', 'minorPent')).toEqual({ degree: 2, label: 'b3', pc: 'C' });
    expect(degreeOf('Bb', 'E', 'blues')).toEqual({ degree: 4, label: 'b5', pc: 'Bb' });
    expect(degreeOf('E', 'E', 'phrygian')).toEqual({ degree: 1, label: '1', pc: 'E' });
  });

  it('matches by sound, and reports the scale spelling', () => {
    expect(degreeOf('A#', 'F', 'major')).toEqual({ degree: 4, label: '4', pc: 'Bb' });
    expect(degreeOf(parseNote('F4'), 'F#', 'major')).toEqual({ degree: 7, label: '7', pc: 'E#' });
  });

  it('returns null for a note outside the scale', () => {
    expect(degreeOf('F#', 'C', 'major')).toBeNull();
    expect(degreeOf('B', 'A', 'minorPent')).toBeNull();
  });
});
