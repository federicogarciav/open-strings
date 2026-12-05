import type { Letter, Note, PitchClass } from './types';

const LETTER_SEMITONES: Record<Letter, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const PC_PATTERN = /^([A-G])(##|bb|#|b)?$/;
const NOTE_PATTERN = /^([A-G](?:##|bb|#|b)?)(-?\d+)$/;

export const SHARP_NAMES: readonly PitchClass[] = [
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
];
export const FLAT_NAMES: readonly PitchClass[] = [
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
];

/** Wraps any integer into 0..11. */
export const mod12 = (n: number): number => ((n % 12) + 12) % 12;

export function isPitchClass(value: string): value is PitchClass {
  return PC_PATTERN.test(value);
}

export function parsePitchClass(value: string): PitchClass {
  if (!isPitchClass(value)) throw new Error(`Not a pitch class: ${JSON.stringify(value)}`);
  return value;
}

/** Parses scientific pitch notation such as "F#3" or "Bb-1". Strict: uppercase letter, no spaces. */
export function parseNote(text: string): Note {
  const match = NOTE_PATTERN.exec(text);
  if (!match) throw new Error(`Not a note: ${JSON.stringify(text)}`);
  const [, pc, octave] = match as unknown as [string, PitchClass, string];
  return { pc, octave: Number(octave) };
}

export const formatNote = (note: Note): string => `${note.pc}${note.octave}`;

export const letterOf = (pc: PitchClass): Letter => pc[0] as Letter;

/** +1 per sharp, -1 per flat. */
export function alterationOf(pc: PitchClass): number {
  const accidentals = pc.slice(1);
  return accidentals.split('#').length - accidentals.split('b').length;
}

/** Semitones above the letter C, ignoring octave wrap: B# is 12, Cb is -1. */
const rawSemitones = (pc: PitchClass): number => LETTER_SEMITONES[letterOf(pc)] + alterationOf(pc);

/** Pitch class number 0..11, C = 0. */
export const chroma = (pc: PitchClass): number => mod12(rawSemitones(pc));

/** MIDI number; the octave belongs to the letter, so B#3 = 60 = C4. */
export const midi = (note: Note): number => 12 * (note.octave + 1) + rawSemitones(note.pc);

/** Spells a MIDI number with plain sharps or flats. */
export function noteFromMidi(value: number, accidentals: 'sharps' | 'flats' = 'sharps'): Note {
  if (!Number.isInteger(value)) throw new Error(`Not a MIDI number: ${value}`);
  const names = accidentals === 'flats' ? FLAT_NAMES : SHARP_NAMES;
  return noteWithPc(value, names[mod12(value)] as PitchClass);
}

/** Spells a MIDI number with a given pitch class, fixing the octave (60 as B# is B#3). */
export function noteWithPc(value: number, pc: PitchClass): Note {
  if (chroma(pc) !== mod12(value)) throw new Error(`${pc} is not MIDI note ${value}`);
  return { pc, octave: (value - rawSemitones(pc)) / 12 - 1 };
}

/**
 * Moves a note by semitones. Whole octaves (and 0) keep the spelling (E#3 + 12 = E#4); anything else is
 * respelled with plain sharps or flats.
 */
export function transpose(
  note: Note,
  semitones: number,
  accidentals: 'sharps' | 'flats' = 'sharps',
): Note {
  if (semitones % 12 === 0) return { pc: note.pc, octave: note.octave + semitones / 12 };
  return noteFromMidi(midi(note) + semitones, accidentals);
}

export const samePitchClass = (a: PitchClass, b: PitchClass): boolean => chroma(a) === chroma(b);

/** Sort order by pitch class number (C first). */
export const comparePitchClasses = (a: PitchClass, b: PitchClass): number => chroma(a) - chroma(b);

/** Same sound: two notes need the same pitch, otherwise the same pitch class is enough. */
export function areEnharmonic(a: Note | PitchClass, b: Note | PitchClass): boolean {
  if (typeof a === 'object' && typeof b === 'object') return midi(a) === midi(b);
  const pcA = typeof a === 'object' ? a.pc : a;
  const pcB = typeof b === 'object' ? b.pc : b;
  return samePitchClass(pcA, pcB);
}
