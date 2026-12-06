// Words for theory objects, as questions and lessons say them, plus the musical alphabet.
import { chordSymbol } from './chords';
import type { ChordQuality, Key, Letter, PitchClass, ScaleId } from './types';

/** The musical alphabet from C. */
export const LETTERS: readonly Letter[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

/** Moves along the alphabet, wrapping G to A: (G, 1) -> A, (C, -1) -> B, (F, 2) -> A. */
export function stepLetter(letter: Letter, steps: number): Letter {
  if (!Number.isInteger(steps)) throw new RangeError(`Not a whole number of letters: ${steps}`);
  const index = LETTERS.indexOf(letter) + steps;
  return LETTERS[((index % 7) + 7) % 7] as Letter;
}

const INTERVAL_LONG: Record<string, string> = {
  m2: 'minor 2nd',
  M2: 'major 2nd',
  m3: 'minor 3rd',
  M3: 'major 3rd',
  P4: 'perfect 4th',
  A4: 'augmented 4th',
  d5: 'diminished 5th',
  P5: 'perfect 5th',
  m6: 'minor 6th',
  M6: 'major 6th',
  m7: 'minor 7th',
  M7: 'major 7th',
  P8: 'octave',
};

/** "major 3rd" for M3, "octave" for P8: the named intervals m2 to P8. */
export function intervalLongName(name: string): string {
  const long = INTERVAL_LONG[name];
  if (long === undefined) throw new Error(`No long name for interval ${JSON.stringify(name)}`);
  return long;
}

// Spoken names; the symbol-like ones (G7, Dsus4, Cadd9) read best as the symbol itself.
const QUALITY_NAME: Record<ChordQuality, (root: PitchClass) => string> = {
  '5': (r) => `${chordSymbol(r, '5')} power chord`,
  maj: (r) => `${r} major`,
  min: (r) => `${r} minor`,
  dim: (r) => `${r} diminished`,
  aug: (r) => `${r} augmented`,
  sus2: (r) => chordSymbol(r, 'sus2'),
  sus4: (r) => chordSymbol(r, 'sus4'),
  maj7: (r) => `${r} major 7th`,
  min7: (r) => `${r} minor 7th`,
  '7': (r) => chordSymbol(r, '7'),
  add9: (r) => chordSymbol(r, 'add9'),
  m7b5: (r) => `${r} half-diminished (${chordSymbol(r, 'm7b5')})`,
};

/** "A minor", "G5 power chord", "G7". */
export const chordName = (root: PitchClass, quality: ChordQuality): string =>
  QUALITY_NAME[quality](root);

const SCALE_NAME: Record<ScaleId, string> = {
  major: 'major',
  naturalMinor: 'natural minor',
  minorPent: 'minor pentatonic',
  majorPent: 'major pentatonic',
  blues: 'blues',
  harmonicMinor: 'harmonic minor',
  dorian: 'Dorian',
  phrygian: 'Phrygian',
  lydian: 'Lydian',
  mixolydian: 'Mixolydian',
  locrian: 'Locrian',
};

/** "minor pentatonic", "Dorian". */
export const scaleName = (id: ScaleId): string => SCALE_NAME[id];

/** "G major", "F# minor". */
export const keyName = (key: Key): string => `${key.tonic} ${key.mode}`;
