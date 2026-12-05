import { FLAT_NAMES, SHARP_NAMES, chroma, mod12, noteWithPc } from './notes';
import { transposeBy } from './intervals';
import type { AccidentalPref, Key, Note, PitchClass } from './types';

// Most common name for each pitch class when nothing else decides.
const AUTO_NAMES: readonly PitchClass[] = [
  'C',
  'C#',
  'D',
  'Eb',
  'E',
  'F',
  'F#',
  'G',
  'Ab',
  'A',
  'Bb',
  'B',
];

export type SpellingContext = { accidentals?: AccidentalPref; key?: Key };

const NAMES: Record<AccidentalPref, readonly PitchClass[]> = {
  sharps: SHARP_NAMES,
  flats: FLAT_NAMES,
  auto: AUTO_NAMES,
};

// How each pitch class is spelled relative to a key's tonic. It holds every note of the major and
// natural minor scales, plus the raised 6th and 7th of melodic and harmonic minor (M6, M7) and the
// blue and borrowed notes (b2, b3, b5, b6, b7), so one table serves both modes.
const FROM_TONIC = [
  'P1',
  'm2',
  'M2',
  'm3',
  'M3',
  'P4',
  'd5',
  'P5',
  'm6',
  'M6',
  'm7',
  'M7',
] as const;

/**
 * Names a pitch class number. With a key, the note is spelled by its interval from the tonic: E# in
 * F# major, G# (not Ab) in A minor, Bb (not A#) as the b3 of G. Without a key, or if the key can't
 * spell it (past a double accidental), the accidentals setting decides ('auto' = C# Eb F# Ab Bb).
 */
export function spellChroma(value: number, context: SpellingContext = {}): PitchClass {
  const c = mod12(value);
  if (context.key) {
    const { tonic } = context.key;
    try {
      return transposeBy(tonic, FROM_TONIC[mod12(c - chroma(tonic))] as string);
    } catch {
      // Unspellable from this tonic (M7 of F## major is E###): use the setting below.
    }
  }
  return NAMES[context.accidentals ?? 'auto'][c] as PitchClass;
}

/** Spells a MIDI number as a note, with the same rules as spellChroma. */
export const spellMidi = (value: number, context: SpellingContext = {}): Note =>
  noteWithPc(value, spellChroma(value, context));
