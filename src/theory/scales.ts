import { interval, transposeBy } from './intervals';
import { chroma } from './notes';
import type { Interval, IntervalQuality, Note, PitchClass, ScaleId } from './types';

const FORMULAS: Record<ScaleId, readonly string[]> = {
  major: ['P1', 'M2', 'M3', 'P4', 'P5', 'M6', 'M7'],
  naturalMinor: ['P1', 'M2', 'm3', 'P4', 'P5', 'm6', 'm7'],
  minorPent: ['P1', 'm3', 'P4', 'P5', 'm7'],
  majorPent: ['P1', 'M2', 'M3', 'P5', 'M6'],
  blues: ['P1', 'm3', 'P4', 'd5', 'P5', 'm7'],
  harmonicMinor: ['P1', 'M2', 'm3', 'P4', 'P5', 'm6', 'M7'],
  dorian: ['P1', 'M2', 'm3', 'P4', 'P5', 'M6', 'm7'],
  phrygian: ['P1', 'm2', 'm3', 'P4', 'P5', 'm6', 'm7'],
  lydian: ['P1', 'M2', 'M3', 'A4', 'P5', 'M6', 'M7'],
  mixolydian: ['P1', 'M2', 'M3', 'P4', 'P5', 'M6', 'm7'],
  locrian: ['P1', 'm2', 'm3', 'P4', 'd5', 'm6', 'm7'],
};

export const SCALE_IDS = Object.keys(FORMULAS) as readonly ScaleId[];

/** The scale's intervals from the root, e.g. dorian = P1 M2 m3 P4 P5 M6 m7. */
export const scaleFormula = (id: ScaleId): string[] => [...FORMULAS[id]];

/** The scale spelled from a root: one letter per degree, so Bb major has Eb, never D#. */
export const scaleNotes = (root: PitchClass, id: ScaleId): PitchClass[] =>
  FORMULAS[id].map((name) => transposeBy(root, name));

// P never occurs on 2/3/6/7 and M/m never on 1/4/5 (interval() refuses them); listed for a total map.
const PERFECT_MARK: Record<IntervalQuality, string> = {
  dd: 'bb',
  d: 'b',
  m: '',
  M: '',
  P: '',
  A: '#',
  AA: '##',
};
const MAJOR_MARK: Record<IntervalQuality, string> = {
  dd: 'bbb',
  d: 'bb',
  m: 'b',
  M: '',
  P: '',
  A: '#',
  AA: '##',
};

/** Degree label relative to the major scale: m3 -> b3, A4 -> #4, d5 -> b5, M9 -> 9. */
export function degreeLabel(iv: Interval): string {
  const perfectable = [1, 4, 5].includes(((iv.number - 1) % 7) + 1);
  const mark = (perfectable ? PERFECT_MARK : MAJOR_MARK)[iv.quality];
  return `${mark}${iv.number}`;
}

/** Degree labels of a scale, e.g. minor pentatonic = 1 b3 4 5 b7. */
export const scaleDegreeLabels = (id: ScaleId): string[] =>
  FORMULAS[id].map((name) => degreeLabel(interval(name)));

export type Degree = { degree: number; label: string; pc: PitchClass };

/**
 * Where a note sits in a scale, matched by sound (A# finds Bb in F major). Returns the 1-based degree,
 * its label and the scale's own spelling, or null if the note is not in the scale.
 */
export function degreeOf(note: PitchClass | Note, root: PitchClass, id: ScaleId): Degree | null {
  const target = chroma(typeof note === 'string' ? note : note.pc);
  const notes = scaleNotes(root, id);
  const index = notes.findIndex((pc) => chroma(pc) === target);
  if (index < 0) return null;
  return {
    degree: index + 1,
    label: degreeLabel(interval(FORMULAS[id][index] as string)),
    pc: notes[index] as PitchClass,
  };
}
