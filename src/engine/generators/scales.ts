// completeScale, spellScale and scaleDegree: scales on paper and on the neck (units 6, 9, 10).
import { z } from 'zod';
import {
  FLAT_NAMES,
  SCALE_IDS,
  SHARP_NAMES,
  chroma,
  degreeOf,
  midiAt,
  noteAt,
  pentatonicBox,
  scaleDegreeLabels,
  scaleName,
  scaleNotes,
  scaleShape,
  spellChroma,
  type PitchClass,
  type ScaleId,
  type Tuning,
} from '../../theory';
import { int, pick, sample, shuffle, type Rng } from '../rng';
import {
  ALL_STRINGS,
  NATURAL_NAMES,
  arp,
  cellsIn,
  countRangeSchema,
  fretsSchema,
  pitchClassSchema,
  posKey,
  spelledAt,
  stringsSchema,
  voice,
  withDistractors,
  type Generator,
} from './common';
import type { BoardMarker, Difficulty } from './types';

const scaleId = z.enum(SCALE_IDS as [ScaleId, ...ScaleId[]]);
const MODES: ScaleId[] = ['dorian', 'phrygian', 'lydian', 'mixolydian', 'locrian'];

/** Section 9 drill table, "Scale patterns": the scales each level practises. */
const LADDER_SCALES: Record<Difficulty, ScaleId[]> = {
  1: ['major', 'minorPent'],
  2: ['major'],
  3: ['minorPent', 'majorPent'],
  4: ['naturalMinor', 'harmonicMinor'],
  5: MODES,
};

/** The notes of a scale, or null when the root can't spell it (G# major needs F##... and worse). */
function safeScale(root: PitchClass, id: ScaleId): PitchClass[] | null {
  try {
    return scaleNotes(root, id);
  } catch {
    return null;
  }
}

// ---------- completeScale ----------

const completeParams = z.strictObject({
  scales: z.array(scaleId).min(1),
  roots: z.array(pitchClassSchema).min(1),
  /** 'pattern': pentatonic boxes, or a one-position shape for the other scales. 'string': one string. */
  shape: z.enum(['pattern', 'string']),
  boxes: z.array(z.number().int().min(1).max(5)).min(1),
  rootStrings: z.array(z.union([z.literal(5), z.literal(6)])).min(1),
  /** For shape 'string': the strings to choose from. */
  strings: stringsSchema,
  /** The shape must fit inside these frets. */
  frets: fretsSchema,
  /** How many notes to hide. */
  gaps: countRangeSchema(2, 8),
});
type CompleteParams = z.infer<typeof completeParams>;

const COMPLETE_GAPS: Record<Difficulty, [number, number]> = {
  1: [2, 2],
  2: [2, 3],
  3: [3, 3],
  4: [3, 4],
  5: [3, 4],
};

function completeLadder(d: Difficulty): Partial<CompleteParams> {
  return {
    scales: LADDER_SCALES[d],
    roots: [...NATURAL_NAMES],
    shape: 'pattern',
    boxes: d === 3 ? [1, 2, 3, 4, 5] : [1],
    rootStrings: d === 1 ? [6] : [6, 5],
    strings: ALL_STRINGS,
    frets: [0, 15],
    gaps: COMPLETE_GAPS[d],
  };
}

type Shape = {
  scale: ScaleId;
  root: PitchClass;
  where: string;
  strings: number[];
  notes: BoardMarker[];
};

const isPent = (id: ScaleId): id is 'minorPent' | 'majorPent' =>
  id === 'minorPent' || id === 'majorPent';

/** Scale notes on one string between the frets, labelled by degree. */
function stringRun(
  t: Tuning,
  root: PitchClass,
  id: ScaleId,
  string: number,
  frets: [number, number],
) {
  return cellsIn([string], frets).flatMap((pos): BoardMarker[] => {
    const deg = degreeOf(noteAt(t, pos), root, id);
    return deg ? [{ ...pos, degree: deg.label, name: deg.pc }] : [];
  });
}

/** The shapes of one scale that the params allow and that fit inside the frets. */
function* shapesOf(t: Tuning, p: CompleteParams, scale: ScaleId): IterableIterator<Shape> {
  // At least 4 notes, one of them a root (it stays on the board as the anchor), inside the frets.
  const fits = (notes: readonly BoardMarker[]) =>
    notes.length >= 4 &&
    notes.some((n) => n.degree === '1') &&
    notes.every((n) => n.fret >= p.frets[0] && n.fret <= p.frets[1]);
  const markers = (notes: ReturnType<typeof scaleShape>): BoardMarker[] =>
    notes.map((n) => ({ string: n.string, fret: n.fret, degree: n.label, name: n.note.pc }));
  for (const root of new Set(p.roots)) {
    if (!safeScale(root, scale)) continue;
    if (p.shape === 'string') {
      for (const s of new Set(p.strings)) {
        const notes = stringRun(t, root, scale, s, p.frets);
        if (fits(notes)) yield { scale, root, where: ` on string ${s}`, strings: [s], notes };
      }
    } else if (isPent(scale)) {
      for (const box of new Set(p.boxes)) {
        const notes = markers(pentatonicBox(root, scale, box, t, p.frets[0]));
        if (fits(notes)) yield { scale, root, where: `, box ${box}`, strings: ALL_STRINGS, notes };
      }
    } else {
      for (const rs of new Set(p.rootStrings)) {
        const notes = markers(scaleShape(root, scale, rs, t, p.frets[0]));
        const where = `, root on string ${rs}`;
        if (fits(notes)) yield { scale, root, where, strings: ALL_STRINGS, notes };
      }
    }
  }
}

export const completeScale: Generator<CompleteParams> = {
  id: 'completeScale',
  produces: 'completeScale',
  schema: completeParams,
  defaults: completeLadder,
  generate(p, t, rng, difficulty) {
    // A scale first, so each scale asked for is as likely as the others. Only the picked one has all
    // its shapes built: doing that for every scale on every question was slow enough to time out the
    // mutation run on CI.
    const scales = [...new Set(p.scales)].filter((s) => !shapesOf(t, p, s).next().done);
    if (scales.length === 0) throw new Error('No scale shape fits these frets');
    const scale = pick(rng, scales);
    const shape = pick(rng, [...shapesOf(t, p, scale)]);
    const { root, notes } = shape;
    const k = Math.min(int(rng, ...p.gaps), notes.length - 2);
    // One root always stays on the board, so the shape has an anchor.
    const anchor = pick(
      rng,
      notes.filter((n) => n.degree === '1'),
    );
    const hidden = new Set(
      sample(
        rng,
        notes.filter((n) => n !== anchor),
        k,
      ).map(posKey),
    );
    const shown = notes.filter((n) => !hidden.has(posKey(n)));
    const reveal = notes.filter((n) => hidden.has(posKey(n)));
    const frets = notes.map((n) => n.fret);
    const from = Math.max(p.frets[0], Math.min(...frets) - 1);
    const to = Math.min(p.frets[1], Math.max(...frets) + 1);
    const byPitch = [...reveal].sort((a, b) => midiAt(t, a) - midiAt(t, b));
    return {
      id: `completeScale:${t.id}:${root}:${scale}:${shape.where}:${[...hidden].join(',')}`,
      type: 'completeScale',
      prompt: `${root} ${scaleName(scale)}${shape.where}: tap the ${k} missing notes.`,
      payload: {
        board: {
          tuning: t.id,
          fretRange: [from, to],
          strings: shape.strings,
          shown,
          labels: 'degrees',
        },
        mode: 'all',
        reveal,
      },
      answer: reveal.map((n) => ({ string: n.string, fret: n.fret })),
      difficulty,
      sound: arp(byPitch.map((n) => spelledAt(t, n, n.name!))),
    };
  },
};

// ---------- spellScale ----------

const spellParams = z.strictObject({
  scales: z.array(scaleId).min(1),
  roots: z.array(pitchClassSchema).min(1),
  /** Extra wrong chips: wrong spellings of the scale's own sounds first (A# in Bb major). */
  distractors: z.number().int().min(0).max(4),
});
type SpellParams = z.infer<typeof spellParams>;

const SPELL_ROOTS: Record<Difficulty, PitchClass[]> = {
  1: ['C', 'G', 'D', 'F', 'A', 'E'],
  2: ['C', 'G', 'D', 'A', 'E', 'F', 'Bb', 'Eb'],
  3: ['C', 'D', 'E', 'F', 'G', 'A', 'B', 'F#', 'Bb'],
  4: ['A', 'E', 'B', 'D', 'G', 'C', 'F#'],
  5: [...NATURAL_NAMES],
};
const SPELL_DISTRACTORS: Record<Difficulty, number> = { 1: 0, 2: 1, 3: 1, 4: 2, 5: 2 };

/** Root and scale pairs from the params that theory can spell. */
function spellable(p: { scales: ScaleId[]; roots: PitchClass[] }) {
  const pairs = p.scales.flatMap((scale) =>
    [...new Set(p.roots)].flatMap((root) => {
      const notes = safeScale(root, scale);
      return notes ? [{ scale, root, notes }] : [];
    }),
  );
  if (pairs.length === 0) throw new Error('No scale these roots can spell');
  return pairs;
}

/** Wrong chips: other spellings of the scale's sounds, then sounds outside the scale. */
function wrongChips(rng: Rng, notes: readonly PitchClass[], n: number): PitchClass[] {
  const respelled = notes
    .flatMap((pc) => [SHARP_NAMES[chroma(pc)]!, FLAT_NAMES[chroma(pc)]!])
    .filter((pc, i, all) => !notes.includes(pc) && all.indexOf(pc) === i);
  const inScale = new Set(notes.map(chroma));
  const outside = Array.from({ length: 12 }, (_, c) => c)
    .filter((c) => !inScale.has(c))
    .map((c) => spellChroma(c, { accidentals: 'auto' }));
  const first = sample(rng, respelled, Math.min(n, respelled.length));
  return [...first, ...sample(rng, outside, Math.min(n - first.length, outside.length))];
}

export const spellScale: Generator<SpellParams> = {
  id: 'spellScale',
  produces: 'spellScale',
  schema: spellParams,
  defaults: (d) => ({
    scales: LADDER_SCALES[d],
    roots: SPELL_ROOTS[d],
    distractors: SPELL_DISTRACTORS[d],
  }),
  generate(p, _t, rng, difficulty) {
    const pairs = spellable(p);
    const scale = pick(rng, [...new Set(pairs.map((x) => x.scale))]);
    const { root, notes } = pick(
      rng,
      pairs.filter((x) => x.scale === scale),
    );
    const chips = shuffle(rng, [...notes, ...wrongChips(rng, notes, p.distractors)]);
    return {
      id: `spellScale:${root}:${scale}:${chips.join('|')}`,
      type: 'spellScale',
      prompt: `Put the notes of ${root} ${scaleName(scale)} in order, from the root.`,
      payload: { chips },
      answer: notes,
      difficulty,
      sound: arp(voice(notes, 3)),
    };
  },
};

// ---------- scaleDegree ----------

const degreeParams = z.strictObject({
  scales: z.array(scaleId).min(1),
  roots: z.array(pitchClassSchema).min(1),
  /** Steps of the scale to ask about, 1 = root (a pentatonic has 5). */
  degrees: z.array(z.number().int().min(1).max(7)).min(1),
  /** 'note': "which note is degree 5?"; 'degree': "which degree is G?". */
  ask: z.enum(['note', 'degree', 'both']),
});
type DegreeParams = z.infer<typeof degreeParams>;

const ALL_DEGREES = [1, 2, 3, 4, 5, 6, 7];
function degreeLadder(d: Difficulty): Partial<DegreeParams> {
  switch (d) {
    case 1:
      return { scales: LADDER_SCALES[1], roots: ['C', 'A'], degrees: [1, 3, 5], ask: 'note' };
    case 2:
      return {
        scales: LADDER_SCALES[2],
        roots: ['C', 'G', 'D', 'F'],
        degrees: ALL_DEGREES,
        ask: 'note',
      };
    case 3:
      return {
        scales: LADDER_SCALES[3],
        roots: ['A', 'E', 'D', 'G', 'C'],
        degrees: ALL_DEGREES,
        ask: 'both',
      };
    case 4:
      return {
        scales: LADDER_SCALES[4],
        roots: ['A', 'E', 'D', 'B'],
        degrees: ALL_DEGREES,
        ask: 'both',
      };
    case 5:
      return {
        scales: LADDER_SCALES[5],
        roots: ['D', 'E', 'F', 'G', 'A'],
        degrees: ALL_DEGREES,
        ask: 'both',
      };
  }
}

export const scaleDegree: Generator<DegreeParams> = {
  id: 'scaleDegree',
  produces: 'multipleChoice',
  schema: degreeParams,
  defaults: degreeLadder,
  generate(p, _t, rng, difficulty) {
    // Only scales with at least one asked step (degree 7 doesn't exist in a pentatonic).
    const pairs = spellable(p).filter((x) => p.degrees.some((d) => d <= x.notes.length));
    if (pairs.length === 0) throw new Error('No scale has the degrees asked for');
    const scale = pick(rng, [...new Set(pairs.map((x) => x.scale))]);
    const { root, notes } = pick(
      rng,
      pairs.filter((x) => x.scale === scale),
    );
    const labels = scaleDegreeLabels(scale);
    const index =
      pick(
        rng,
        [...new Set(p.degrees)].filter((d) => d <= notes.length),
      ) - 1;
    const note = notes[index]!;
    const label = labels[index]!;
    const ask = p.ask === 'both' ? pick(rng, ['note', 'degree'] as const) : p.ask;
    const key = `${root} ${scaleName(scale)}`;
    const { options, answer } =
      ask === 'note'
        ? withDistractors<string>(rng, note, notes)
        : withDistractors<string>(rng, label, labels);
    return {
      id: `scaleDegree:${root}:${scale}:${label}:${ask}:${options.join('|')}`,
      type: 'multipleChoice',
      prompt:
        ask === 'note'
          ? `In ${key}, which note is degree ${label}?`
          : `In ${key}, which degree is ${note}?`,
      payload: { options },
      answer,
      srsItemId: `scaleDegree:${root}:${scale}:${label}`,
      difficulty,
      sound: arp(voice([root, note], 3)),
    };
  },
};
