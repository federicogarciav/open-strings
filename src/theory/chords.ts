import { transposeBy } from './intervals';
import type { ChordQuality, PitchClass } from './types';

const FORMULAS: Record<ChordQuality, readonly string[]> = {
  '5': ['P1', 'P5'],
  maj: ['P1', 'M3', 'P5'],
  min: ['P1', 'm3', 'P5'],
  dim: ['P1', 'm3', 'd5'],
  aug: ['P1', 'M3', 'A5'],
  sus2: ['P1', 'M2', 'P5'],
  sus4: ['P1', 'P4', 'P5'],
  maj7: ['P1', 'M3', 'P5', 'M7'],
  min7: ['P1', 'm3', 'P5', 'm7'],
  '7': ['P1', 'M3', 'P5', 'm7'],
  add9: ['P1', 'M3', 'P5', 'M9'],
  m7b5: ['P1', 'm3', 'd5', 'm7'],
};

const SUFFIX: Record<ChordQuality, string> = {
  '5': '5',
  maj: '',
  min: 'm',
  dim: 'dim',
  aug: 'aug',
  sus2: 'sus2',
  sus4: 'sus4',
  maj7: 'maj7',
  min7: 'm7',
  '7': '7',
  add9: 'add9',
  m7b5: 'm7b5',
};

// Explicit list: Object.keys would put the numeric-looking '5' and '7' first.
export const CHORD_QUALITIES: readonly ChordQuality[] = [
  '5',
  'maj',
  'min',
  'dim',
  'aug',
  'sus2',
  'sus4',
  'maj7',
  'min7',
  '7',
  'add9',
  'm7b5',
];

/** Chord tones from the root up, spelled by letter (C aug = C E G#). */
export const chordNotes = (root: PitchClass, quality: ChordQuality): PitchClass[] =>
  FORMULAS[quality].map((name) => transposeBy(root, name));

/** Chord symbol as guitarists write it: C, Am, Bdim, G7, Bm7b5. */
export const chordSymbol = (root: PitchClass, quality: ChordQuality): string =>
  `${root}${SUFFIX[quality]}`;

/** The quality whose spelled notes are exactly these, from this root; null if none. */
export function chordQualityOf(
  root: PitchClass,
  notes: readonly PitchClass[],
): ChordQuality | null {
  const wanted = notes.join(' ');
  const matches = (q: ChordQuality): boolean => {
    try {
      return chordNotes(root, q).join(' ') === wanted;
    } catch {
      return false; // that quality can't be spelled from this root (B# aug needs F###)
    }
  };
  return CHORD_QUALITIES.find(matches) ?? null;
}
