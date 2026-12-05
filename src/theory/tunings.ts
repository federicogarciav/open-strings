import { chroma, midi, mod12, parseNote } from './notes';
import { spellMidi, type SpellingContext } from './spelling';
import type { FretPos, FretRange, Note, PitchClass, Tuning, TuningId } from './types';

const tuning = (id: TuningId, name: string, notes: string): Tuning => ({
  id,
  name,
  strings: notes.split(' ').map(parseNote),
});

/** Open strings listed lowest first: strings[0] is string 6. */
export const TUNINGS: Record<TuningId, Tuning> = {
  standard: tuning('standard', 'Standard (E A D G B E)', 'E2 A2 D3 G3 B3 E4'),
  dropD: tuning('dropD', 'Drop D (D A D G B E)', 'D2 A2 D3 G3 B3 E4'),
  facgce: tuning('facgce', 'FACGCE', 'F2 A2 C3 G3 C4 E4'),
};

export const TUNING_IDS: readonly TuningId[] = ['standard', 'dropD', 'facgce'];

export const stringCount = (t: Tuning): number => t.strings.length;

function checkString(t: Tuning, string: number): void {
  if (!Number.isInteger(string) || string < 1 || string > stringCount(t)) {
    throw new RangeError(`No string ${string} in ${t.name}`);
  }
}

export function assertFretRange([from, to]: FretRange): void {
  if (from < 0 || to < from) throw new RangeError(`Bad fret range [${from}, ${to}]`);
}

/** The open note of a string (1 = highest). */
export function openNote(t: Tuning, string: number): Note {
  checkString(t, string);
  return t.strings[stringCount(t) - string] as Note;
}

export function midiAt(t: Tuning, pos: FretPos): number {
  if (!Number.isInteger(pos.fret) || pos.fret < 0) throw new RangeError(`Bad fret ${pos.fret}`);
  return midi(openNote(t, pos.string)) + pos.fret;
}

/** The note at a fret, spelled with the given context (key or accidentals setting). */
export const noteAt = (t: Tuning, pos: FretPos, context?: SpellingContext): Note =>
  spellMidi(midiAt(t, pos), context);

/** Every position of a pitch class in a fret range, string 6 first, then by fret. */
export function positionsOf(pc: PitchClass, t: Tuning, range: FretRange): FretPos[] {
  assertFretRange(range);
  const [from, to] = range;
  const target = chroma(pc);
  const result: FretPos[] = [];
  for (let string = stringCount(t); string >= 1; string--) {
    const first = mod12(target - midi(openNote(t, string)));
    for (let fret = first; fret <= to; fret += 12) {
      if (fret >= from) result.push({ string, fret });
    }
  }
  return result;
}

export type OctavePosition = { pos: FretPos; octaves: number };

/**
 * The other places in the range with the same pitch class as pos, each with how many octaves it sits
 * above (+) or below (-) the note at pos. Unisons on another string have octaves = 0.
 */
export function octavePositions(t: Tuning, pos: FretPos, range: FretRange): OctavePosition[] {
  const base = midiAt(t, pos);
  return positionsOf(noteAt(t, pos).pc, t, range)
    .filter((p) => p.string !== pos.string || p.fret !== pos.fret)
    .map((p) => ({ pos: p, octaves: (midiAt(t, p) - base) / 12 }));
}
