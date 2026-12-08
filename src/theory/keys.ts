import { chordQualityOf, chordSymbol } from './chords';
import { transposeBy } from './intervals';
import { FLAT_NAMES, SHARP_NAMES, alterationOf, chroma, letterOf } from './notes';
import { scaleNotes } from './scales';
import type { ChordQuality, Key, KeyMode, Letter, PitchClass, ScaleId } from './types';

/** C, then the 7 sharp keys, then the 7 flat keys. */
export const MAJOR_KEY_TONICS: readonly PitchClass[] = [
  'C',
  'G',
  'D',
  'A',
  'E',
  'B',
  'F#',
  'C#',
  'F',
  'Bb',
  'Eb',
  'Ab',
  'Db',
  'Gb',
  'Cb',
];

export type DiatonicChord = {
  degree: number;
  numeral: string;
  root: PitchClass;
  quality: ChordQuality;
  symbol: string;
  notes: PitchClass[];
};

export type KeySignature = {
  count: number;
  type: 'sharps' | 'flats' | 'none';
  accidentals: PitchClass[];
};

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'] as const;
const SHARP_ORDER: readonly Letter[] = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
const FLAT_ORDER: readonly Letter[] = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];

/** The major scale for a major key, the natural minor scale for a minor key. */
export const keyScale = (key: Key): PitchClass[] =>
  scaleNotes(key.tonic, key.mode === 'major' ? 'major' : 'naturalMinor');

export const relativeKey = (key: Key): Key =>
  key.mode === 'major'
    ? { tonic: transposeBy(key.tonic, 'M6'), mode: 'minor' }
    : { tonic: transposeBy(key.tonic, 'm3'), mode: 'major' };

/** Relative minors of MAJOR_KEY_TONICS, in the same order. */
export const MINOR_KEY_TONICS: readonly PitchClass[] = MAJOR_KEY_TONICS.map(
  (tonic) => relativeKey({ tonic, mode: 'major' }).tonic,
);

// Case of the numeral (true = uppercase) and what follows it, per chord quality.
const NUMERAL_STYLE: Record<ChordQuality, readonly [boolean, string]> = {
  '5': [true, '5'],
  maj: [true, ''],
  min: [false, ''],
  dim: [false, '°'],
  aug: [true, '+'],
  sus2: [true, 'sus2'],
  sus4: [true, 'sus4'],
  maj7: [true, 'maj7'],
  min7: [false, '7'],
  '7': [true, '7'],
  add9: [true, 'add9'],
  m7b5: [false, 'ø7'],
};

/** Roman numeral for a chord on a scale degree: (5, '7') -> V7, (7, 'dim') -> vii°. */
export function romanNumeral(degree: number, quality: ChordQuality): string {
  const roman = ROMAN[degree - 1];
  if (!roman) throw new RangeError(`No scale degree ${degree} (1..7)`);
  const [upper, suffix] = NUMERAL_STYLE[quality];
  return `${upper ? roman : roman.toLowerCase()}${suffix}`;
}

/** Stacks thirds on each degree of a 7-note scale: 3 notes for triads, 4 for 7th chords. */
function stack(scale: readonly PitchClass[], size: 3 | 4, prefix = ''): DiatonicChord[] {
  return scale.map((root, i) => {
    const notes = Array.from({ length: size }, (_, k) => scale[(i + 2 * k) % 7] as PitchClass);
    const quality = chordQualityOf(root, notes);
    if (!quality) throw new Error(`Unknown chord ${notes.join(' ')}`);
    return {
      degree: i + 1,
      numeral: `${prefix}${romanNumeral(i + 1, quality)}`,
      root,
      quality,
      symbol: chordSymbol(root, quality),
      notes,
    };
  });
}

/** I ii iii IV V vi vii° in major; i ii° III iv v VI VII in minor. */
export const diatonicTriads = (key: Key): DiatonicChord[] => stack(keyScale(key), 3);

/** Imaj7 ii7 iii7 IVmaj7 V7 vi7 viiø7 in major; i7 iiø7 IIImaj7 iv7 v7 VImaj7 VII7 in minor. */
export const diatonicSevenths = (key: Key): DiatonicChord[] => stack(keyScale(key), 4);

// The 7-note scale a 5- or 6-note scale's chords come from.
const PARENT: Partial<Record<ScaleId, ScaleId>> = {
  minorPent: 'naturalMinor',
  blues: 'naturalMinor',
  majorPent: 'major',
};

/**
 * Triads stacked on each degree of a scale (D Phrygian: Dm Eb F Gm Adim Bb Cm). The pentatonics and
 * blues take their parent key's chords. Numerals count from the scale's own root.
 */
export const scaleTriads = (root: PitchClass, id: ScaleId): DiatonicChord[] =>
  stack(scaleNotes(root, parentScale(id)), 3);

/** The 7-note scale a scale's chords come from: the scale itself when it has 7 notes. */
export const parentScale = (id: ScaleId): ScaleId => PARENT[id] ?? id;

// A double sharp or flat costs 4, so it loses any tie with single accidentals.
const accidentalCost = (pcs: PitchClass[]): number =>
  pcs.reduce((n, pc) => n + alterationOf(pc) ** 2, 0);

/**
 * The spelling of a root that writes its scale with the fewest accidentals: Db minor becomes C#
 * minor (no Fb or Bbb), Eb major stays Eb. On a tie the root keeps the spelling it came with.
 */
export function spellRoot(root: PitchClass, id: ScaleId): PitchClass {
  const cost = (pc: PitchClass) => accidentalCost(scaleNotes(pc, id));
  const c = chroma(root);
  return [SHARP_NAMES[c]!, FLAT_NAMES[c]!].reduce(
    (best, pc) => (cost(pc) < cost(best) ? pc : best),
    root,
  );
}

/** bVI and bVII of a major key, borrowed from its parallel minor (C major: Ab and Bb). */
export const borrowedChords = (tonic: PitchClass): DiatonicChord[] =>
  stack(scaleNotes(tonic, 'naturalMinor'), 3, 'b').slice(5);

/** The chord for a numeral in a key, borrowed bVI/bVII included for major keys. */
export function chordForNumeral(key: Key, name: string): DiatonicChord {
  const candidates = [
    ...diatonicTriads(key),
    ...diatonicSevenths(key),
    ...(key.mode === 'major' ? borrowedChords(key.tonic) : []),
  ];
  const chord = candidates.find((c) => c.numeral === name);
  if (!chord) throw new Error(`Unknown numeral ${name} in ${key.tonic} ${key.mode}`);
  return chord;
}

/** Sharps or flats in the key signature, in signature order (F# C# G#... or Bb Eb Ab...). */
export function keySignature(key: Key): KeySignature {
  const scale = keyScale(key);
  const altered = (mark: '#' | 'b', order: readonly Letter[]) =>
    order
      .map((letter) => scale.find((pc) => letterOf(pc) === letter))
      .filter((pc): pc is PitchClass => pc !== undefined && pc.includes(mark));
  const sharps = altered('#', SHARP_ORDER);
  const flats = altered('b', FLAT_ORDER);
  if (sharps.length) return { count: sharps.length, type: 'sharps', accidentals: sharps };
  if (flats.length) return { count: flats.length, type: 'flats', accidentals: flats };
  return { count: 0, type: 'none', accidentals: [] };
}

/**
 * The 12 keys around the circle of fifths, starting at C (or A for minor): up a fifth six times to
 * F#, then the flat side (Db Ab Eb Bb F).
 */
export function circleOfFifths(mode: KeyMode = 'major'): PitchClass[] {
  const sharpSide: PitchClass[] = ['C'];
  for (let i = 0; i < 6; i++) sharpSide.push(transposeBy(sharpSide[i] as PitchClass, 'P5'));
  const flatSide: PitchClass[] = [];
  let pc: PitchClass = 'C';
  for (let i = 0; i < 5; i++) {
    pc = transposeBy(pc, 'P4');
    flatSide.unshift(pc);
  }
  const majors = [...sharpSide, ...flatSide];
  return mode === 'major'
    ? majors
    : majors.map((tonic) => relativeKey({ tonic, mode: 'major' }).tonic);
}
