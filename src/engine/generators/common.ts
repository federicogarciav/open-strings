// Shared pieces for the generators: params schemas, the note window, option lists and sound.
import { z } from 'zod';
import {
  SHARP_NAMES,
  chroma,
  formatNote,
  isPitchClass,
  midi,
  midiAt,
  mod12,
  noteWithPc,
  spellChroma,
  type AccidentalPref,
  type FretPos,
  type FretRange,
  type Note,
  type PitchClass,
  type Tuning,
} from '../../theory';
import { pick, sample, shuffle, type Rng } from '../rng';
import type { Difficulty, GeneratorId, Question, QuestionType, Sound } from './types';

/**
 * A question generator (docs/PLAN.md section 8): a pure function of params, tuning, a seeded rng and
 * a difficulty. `defaults` maps the difficulty to the section 9 drill table; content params override.
 */
export type Generator<P> = {
  id: GeneratorId;
  produces: QuestionType;
  schema: z.ZodType<P>;
  defaults: (difficulty: Difficulty) => Partial<P>;
  // Method syntax on purpose: the registry stores generators with different params side by side.
  generate(params: P, tuning: Tuning, rng: Rng, difficulty: Difficulty): Question;
};

export const ALL_STRINGS = [1, 2, 3, 4, 5, 6];

export const stringsSchema = z.array(z.number().int().min(1).max(6)).min(1);
export const fretSchema = z.number().int().min(0).max(24);
export const fretsSchema = z
  .tuple([fretSchema, fretSchema])
  .refine(([from, to]) => from <= to, 'frets go from low to high');
/** A spelled note name such as "F#" or "Bb". */
export const pitchClassSchema = z.custom<PitchClass>(
  (v) => typeof v === 'string' && isPitchClass(v),
  'not a note name',
);
export const accidentalsSchema = z.enum(['sharps', 'flats', 'auto']);
export const timeLimitSchema = z.number().int().positive().optional();
/** A [min, max] pair of small whole numbers, min first. */
export const countRangeSchema = (min: number, max: number) => {
  const n = z.number().int().min(min).max(max);
  return z.tuple([n, n]).refine(([a, b]) => a <= b, 'the range goes from low to high');
};

/** Distinct strings, high to low (1 = high e first). */
export const sortStrings = (strings: readonly number[]): number[] =>
  [...new Set(strings)].sort((a, b) => a - b);

/** Every cell on these strings between the frets, inclusive. */
export function cellsIn(strings: readonly number[], frets: FretRange): FretPos[] {
  const out: FretPos[] = [];
  for (const string of strings) {
    for (let f = frets[0]; f <= frets[1]; f++) out.push({ string, fret: f });
  }
  return out;
}

export const isNaturalChroma = (c: number): boolean =>
  (SHARP_NAMES[mod12(c)] as PitchClass).length === 1;
export const isNatural = (pc: PitchClass): boolean => pc.length === 1;

/** The 12 note names spelled one way: naturals plus sharps, flats or the common mix. */
export const noteNames = (accidentals: AccidentalPref): PitchClass[] =>
  Array.from({ length: 12 }, (_, c) => spellChroma(c, { accidentals }));

export const NATURAL_NAMES: readonly PitchClass[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

/** "string 6", "strings 6 and 5", "strings 4, 3 and 2", "every string". */
export function stringsText(strings: readonly number[]): string {
  if (strings.length === 6) return 'every string';
  const low = [...strings].sort((a, b) => b - a).map(String);
  if (low.length === 1) return `string ${low[0]}`;
  return `strings ${low.slice(0, -1).join(', ')} and ${low.at(-1)}`;
}

export const fretsText = ([from, to]: FretRange): string => `frets ${from}–${to}`;

/**
 * Shuffled options: the right one plus `count - 1` from the pool that `differs` from it and from
 * each other (pass a key such as chroma so no two options sound the same).
 */
export function withDistractors<T>(
  rng: Rng,
  right: T,
  pool: readonly T[],
  sameAs: (t: T) => unknown = (t) => t,
  count = 4,
): { options: T[]; answer: number } {
  const used = new Set([sameAs(right)]);
  const unique: T[] = [];
  for (const t of pool) {
    const k = sameAs(t);
    if (!used.has(k)) {
      used.add(k);
      unique.push(t);
    }
  }
  const distractors = sample(rng, unique, Math.min(count - 1, unique.length));
  const options = shuffle(rng, [right, ...distractors]);
  return { options, answer: options.indexOf(right) };
}

/** Stacks pitch classes upward from an octave: C E G from 4 = C4 E4 G4; B D F from 3 = B3 D4 F4. */
export function voice(pcs: readonly PitchClass[], startOctave: number): Note[] {
  const out: Note[] = [];
  let floor = midi({ pc: 'C', octave: startOctave }) - 1;
  for (const pc of pcs) {
    let m = floor + 1;
    while (mod12(m) !== chroma(pc)) m++;
    out.push(noteWithPc(m, pc));
    floor = m;
  }
  return out;
}

export const arp = (notes: readonly Note[]): Sound => ({
  notes: notes.map(formatNote),
  mode: 'arp',
});
export const chord = (notes: readonly Note[]): Sound => ({
  notes: notes.map(formatNote),
  mode: 'chord',
});

/** The note at a cell, spelled as pc. */
export const spelledAt = (t: Tuning, pos: FretPos, pc: PitchClass): Note =>
  noteWithPc(midiAt(t, pos), pc);

/** Up or down as asked; "both" picks one with the rng. */
export const direction = (rng: Rng, dir: 'up' | 'down' | 'both'): 'up' | 'down' =>
  dir === 'both' ? pick(rng, ['up', 'down'] as const) : dir;

/** Drops undefined keys, so questions compare cleanly. */
export function compact<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}

export const posKey = (p: FretPos): string => `s${p.string}f${p.fret}`;
