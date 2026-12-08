// placeShape (power chords and octaves, units 3 and 5) and the authored multipleChoice.
import { z } from 'zod';
import {
  formatNote,
  octaveShape,
  positionsOf,
  powerChordShape,
  type FretPos,
  type FretRange,
  type PitchClass,
  type ShapeNote,
  type Tuning,
} from '../../theory';
import { pick, shuffle } from '../rng';
import {
  ALL_STRINGS,
  NATURAL_NAMES,
  fretsSchema,
  noteNames,
  pitchClassSchema,
  sortStrings,
  stringsSchema,
  stringsText,
  type Generator,
} from './common';
import type { BoardMarker, Difficulty } from './types';

const shapeParams = z.strictObject({
  shape: z.enum(['power', 'octave']),
  roots: z.array(pitchClassSchema).min(1),
  /** Strings the root may sit on. */
  rootStrings: stringsSchema,
  /** The board drawn: every root on it counts, even when the rest of its shape runs past it. */
  frets: fretsSchema,
});
type ShapeParams = z.infer<typeof shapeParams>;

/**
 * Section 9 drill table, "Power chords". Levels 4 and 5 there are drop D and FACGCE: the tuning
 * comes from the drill, so here they add the root on string 4 and frets up to 15.
 */
function shapeLadder(d: Difficulty): Partial<ShapeParams> {
  const naturals = [...NATURAL_NAMES];
  const all = noteNames('auto');
  switch (d) {
    case 1:
      return { shape: 'power', roots: naturals, rootStrings: [6], frets: [0, 12] };
    case 2:
      return { shape: 'power', roots: naturals, rootStrings: [5], frets: [0, 12] };
    case 3:
      return { shape: 'power', roots: all, rootStrings: [6, 5], frets: [0, 12] };
    case 4:
      return { shape: 'power', roots: all, rootStrings: [6, 5, 4], frets: [0, 12] };
    case 5:
      return { shape: 'power', roots: all, rootStrings: [6, 5, 4], frets: [0, 15] };
  }
}

type Placement = { root: FretPos; notes: ShapeNote[] };

/** The highest fret the generators ever draw (fretsSchema). */
const LAST_FRET = 24;

/** Every spot for the root on the root strings inside the frets that has the shape on the neck. */
function placements(
  t: Tuning,
  shape: ShapeParams['shape'],
  root: PitchClass,
  strings: readonly number[],
  [from, to]: FretRange,
): Placement[] {
  return positionsOf(root, t, [from, to])
    .filter((pos) => strings.includes(pos.string))
    .flatMap((pos) => {
      let notes: ShapeNote[];
      try {
        notes =
          shape === 'power'
            ? powerChordShape(root, pos.string, t, { minFret: pos.fret })
            : octaveShape(root, pos.string, t, pos.fret);
      } catch {
        return []; // no strings above for the shape (a root on string 1 or 2)
      }
      // A root the player can see is a right answer, so only the neck's end rules a shape out.
      const fits = notes[0]!.fret === pos.fret && notes.every((n) => n.fret <= LAST_FRET);
      return fits ? [{ root: pos, notes }] : [];
    });
}

const marker = (n: ShapeNote): BoardMarker => ({
  string: n.string,
  fret: n.fret,
  degree: n.label,
  name: n.note.pc,
});

export const placeShape: Generator<ShapeParams> = {
  id: 'placeShape',
  produces: 'placeShape',
  schema: shapeParams,
  defaults: shapeLadder,
  generate(p, t, rng, difficulty) {
    const strings = sortStrings(p.rootStrings);
    const options = [...new Set(p.roots)]
      .map((root) => ({ root, spots: placements(t, p.shape, root, strings, p.frets) }))
      .filter((o) => o.spots.length > 0);
    if (options.length === 0) throw new Error('No shape fits these frets');
    const { root, spots } = pick(rng, options);
    const where = stringsText(strings);
    return {
      id: `placeShape:${t.id}:${p.shape}:${root}:s${strings.join('')}:f${p.frets.join('-')}`,
      type: 'placeShape',
      prompt:
        p.shape === 'power'
          ? `Tap the root of ${root}5 on ${where}.`
          : `Tap a low ${root} on ${where} for an octave shape.`,
      payload: {
        board: {
          tuning: t.id,
          fretRange: p.frets,
          strings: ALL_STRINGS,
          shown: [],
          labels: 'degrees',
        },
        mode: 'any',
        reveal: spots.map((s) => ({ ...s.root, degree: '1', name: root })),
        shapes: spots.map((s) => s.notes.map(marker)),
      },
      answer: spots.map((s) => s.root),
      // Shapes move with the tuning (drop D's one-finger power chord), so the item names it.
      srsItemId: `shape:${t.id}:${p.shape}:${root}`,
      difficulty,
      sound: { notes: spots[0]!.notes.map((n) => formatNote(n.note)), mode: 'chord' },
    };
  },
};

// ---------- multipleChoice (authored) ----------

const choiceParams = z
  .strictObject({
    prompt: z.string().min(1),
    options: z
      .array(z.string().min(1))
      .min(2)
      .max(6)
      .refine((o) => new Set(o).size === o.length, 'options must differ'),
    /** Index of the right option as written; the order is shuffled per question. */
    answer: z.number().int().min(0),
  })
  .refine((p) => p.answer < p.options.length, 'answer must point at an option');
type ChoiceParams = z.infer<typeof choiceParams>;

export const multipleChoice: Generator<ChoiceParams> = {
  id: 'multipleChoice',
  produces: 'multipleChoice',
  schema: choiceParams,
  defaults: () => ({}),
  generate(p, _t, rng, difficulty) {
    const order = shuffle(
      rng,
      p.options.map((_, i) => i),
    );
    const options = order.map((i) => p.options[i]!);
    return {
      id: `multipleChoice:${p.prompt}:${options.join('|')}`,
      type: 'multipleChoice',
      prompt: p.prompt,
      payload: { options },
      answer: order.indexOf(p.answer),
      difficulty,
    };
  },
};
