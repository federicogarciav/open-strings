// Shared theory types (docs/PLAN.md section 4).

export type Letter = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';
export type Accidental = '' | '#' | 'b' | '##' | 'bb';

/**
 * A spelled pitch class. Section 4 lists the 17 everyday names; correct spelling also needs E#, Fb,
 * B#, Cb and the occasional double accidental (F## in G# harmonic minor), so the type is any letter
 * with up to two sharps or flats.
 */
export type PitchClass = `${Letter}${Accidental}`;

/** A spelled note in scientific pitch notation: the octave belongs to the letter, so B#3 = C4. */
export type Note = { pc: PitchClass; octave: number };

/** How to spell a black key when nothing else decides: always sharps, always flats, or common names. */
export type AccidentalPref = 'sharps' | 'flats' | 'auto';

export type IntervalQuality = 'dd' | 'd' | 'm' | 'M' | 'P' | 'A' | 'AA';

/** An ascending interval, e.g. { name: 'M3', number: 3, quality: 'M', semitones: 4 }. */
export type Interval = {
  name: string;
  number: number;
  quality: IntervalQuality;
  semitones: number;
};

export type ScaleId =
  | 'major'
  | 'naturalMinor'
  | 'minorPent'
  | 'majorPent'
  | 'blues'
  | 'harmonicMinor'
  | 'dorian'
  | 'phrygian'
  | 'lydian'
  | 'mixolydian'
  | 'locrian';

/** Section 4's qualities plus m7b5, which the diatonic 7th chords need (vii in major, ii in minor). */
export type ChordQuality =
  '5' | 'maj' | 'min' | 'dim' | 'aug' | 'sus2' | 'sus4' | 'maj7' | 'min7' | '7' | 'add9' | 'm7b5';

export type KeyMode = 'major' | 'minor';
export type Key = { tonic: PitchClass; mode: KeyMode };

export type TuningId = 'standard' | 'dropD' | 'facgce';
/** strings[0] is the lowest string (string 6 on a six-string). */
export type Tuning = { id: TuningId; name: string; strings: Note[] };

/** Guitar convention: string 1 = high e, string 6 = low E. Fret 0 = open string. */
export type FretPos = { string: number; fret: number };

/** Inclusive fret range [from, to]. */
export type FretRange = readonly [number, number];
