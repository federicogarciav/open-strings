// placeShape (power chords and octaves, units 3 and 5) and the authored multipleChoice.
import { z } from 'zod';
import {
  INTERVAL_NAMES,
  chordName,
  formatNote,
  interval,
  invert,
  midiAt,
  octaveShape,
  positionsOf,
  powerChordShape,
  transposeBy,
  triadShape,
  type FretPos,
  type FretRange,
  type PitchClass,
  type ShapeNote,
  type TriadQuality,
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
  posKey,
  type Generator,
} from './common';
import { spoken } from './intervals';
import type { BoardMarker, Difficulty } from './types';

const moveSchema = z.strictObject({
  interval: z.enum(INTERVAL_NAMES),
  direction: z.enum(['up', 'down']),
});
type Move = z.infer<typeof moveSchema>;

const shapeParams = z
  .strictObject({
    shape: z.enum(['power', 'octave', 'triad']),
    roots: z.array(pitchClassSchema).min(1),
    /** Strings the root may sit on. */
    rootStrings: stringsSchema,
    /** The board drawn: every root on it counts, even when the rest of its shape runs past it. */
    frets: fretsSchema,
    /**
     * Shows a power chord for one of `roots`, moves it by one of these and asks for the new root
     * (lesson 5.4). Only the new root at that pitch counts: an octave away is another move.
     */
    moves: z.array(moveSchema).min(1).optional(),
    /** Strings the chord to move may sit on. `rootStrings` if left out. */
    fromStrings: stringsSchema.optional(),
    /** Triads only: the qualities to ask about, both if left out (lesson 8.7). */
    qualities: z
      .array(z.enum(['maj', 'min']))
      .min(1)
      .optional(),
  })
  .refine((p) => p.moves === undefined || p.shape === 'power', 'moves are for power chords')
  .refine((p) => p.qualities === undefined || p.shape === 'triad', 'qualities are for triads');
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
  quality: TriadQuality = 'maj',
): Placement[] {
  return positionsOf(root, t, [from, to])
    .filter((pos) => strings.includes(pos.string))
    .flatMap((pos) => {
      // A triad always stands on strings 3, 2 and 1, so only a root on string 3 can start one.
      if (shape === 'triad' && pos.string !== 3) return [];
      let notes: ShapeNote[];
      try {
        notes =
          shape === 'power'
            ? powerChordShape(root, pos.string, t, { minFret: pos.fret })
            : shape === 'octave'
              ? octaveShape(root, pos.string, t, pos.fret)
              : triadShape(root, quality, t, pos.fret);
      } catch {
        return []; // no strings above for the shape (a root on string 1 or 2)
      }
      // A root the player can see is a right answer, so only the neck's end rules a shape out.
      const fits = notes[0]!.fret === pos.fret && notes.every((n) => n.fret <= LAST_FRET);
      return fits ? [{ root: pos, notes }] : [];
    });
}

/** The chord a move question shows. */
type Start = Placement & { name: PitchClass; move: Move };
type Option = { root: PitchClass; spots: Placement[]; from?: Start; quality?: TriadQuality };

/** Names nobody looks for on a neck. */
const AWKWARD: readonly string[] = ['E#', 'B#', 'Fb', 'Cb'];

/** Every chord to show for one move, with the spots on the board where the moved one goes. */
function moveOptions(t: Tuning, p: ShapeParams, strings: number[], move: Move): Option[] {
  const [low, high] = p.frets;
  const up = move.direction === 'up';
  const semitones = interval(move.interval).semitones * (up ? 1 : -1);
  return [...new Set(p.roots)].flatMap((name) => {
    // Going down by an interval lands on the letter that going up by its inversion does.
    const root = transposeBy(name, up ? move.interval : invert(move.interval));
    if (root.length > 2 || AWKWARD.includes(root)) return [];
    const targets = placements(t, 'power', root, strings, p.frets);
    return (
      placements(t, 'power', name, sortStrings(p.fromStrings ?? strings), p.frets)
        // The whole chord shown sits on the board.
        .filter((start) => start.notes.every((n) => n.fret >= low && n.fret <= high))
        .flatMap((start) => {
          const pitch = midiAt(t, start.root) + semitones;
          // Nearest the hand first: that spot is the one revealed after a wrong tap.
          const away = (s: Placement) => Math.abs(s.root.fret - start.root.fret);
          const spots = targets
            .filter((s) => midiAt(t, s.root) === pitch)
            .sort((a, b) => away(a) - away(b));
          return spots.length > 0 ? [{ root, spots, from: { ...start, name, move } }] : [];
        })
    );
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
    // One list per move, so each move is asked as often as the others.
    // The same for a triad's qualities.
    const groups: Option[][] = p.moves
      ? p.moves.map((move) => moveOptions(t, p, strings, move))
      : p.shape === 'triad'
        ? [...new Set<TriadQuality>(p.qualities ?? ['maj', 'min'])].map((quality) =>
            [...new Set(p.roots)]
              .map((root) => ({
                root,
                quality,
                spots: placements(t, 'triad', root, strings, p.frets, quality),
              }))
              .filter((o) => o.spots.length > 0),
          )
        : [
            [...new Set(p.roots)]
              .map((root) => ({ root, spots: placements(t, p.shape, root, strings, p.frets) }))
              .filter((o) => o.spots.length > 0),
          ];
    const usable = groups.filter((g) => g.length > 0);
    if (usable.length === 0) throw new Error('No shape fits these frets');
    const { root, spots, from, quality } = pick(
      rng,
      p.moves || p.shape === 'triad' ? pick(rng, usable) : usable[0]!,
    );
    const where = stringsText(strings);
    const kind = quality ? `${p.shape}-${quality}` : p.shape;
    const asked = `placeShape:${t.id}:${kind}:${root}:s${strings.join('')}:f${p.frets.join('-')}`;
    return {
      id: from
        ? `${asked}:${from.move.direction}${from.move.interval}:from-${posKey(from.root)}`
        : asked,
      type: 'placeShape',
      prompt: from
        ? `This is ${from.name}5. Move it ${from.move.direction} ${spoken(from.move.interval)}: tap the new root on ${where}.`
        : quality
          ? `Tap the root of ${chordName(root, quality)} on ${where}.`
          : p.shape === 'power'
            ? `Tap the root of ${root}5 on ${where}.`
            : `Tap a low ${root} on ${where} for an octave shape.`,
      payload: {
        board: {
          tuning: t.id,
          fretRange: p.frets,
          strings: ALL_STRINGS,
          shown: from?.notes.map(marker) ?? [],
          labels: 'degrees',
        },
        mode: 'any',
        reveal: spots.map((s) => ({ ...s.root, degree: '1', name: root })),
        shapes: spots.map((s) => s.notes.map(marker)),
      },
      answer: spots.map((s) => s.root),
      // Shapes move with the tuning (drop D's one-finger power chord), so the item names it.
      // A move is not this fact: getting it wrong says nothing about where the new chord is.
      // No item id names a triad's quality yet, so a triad creates no review item either.
      ...(from || quality ? {} : { srsItemId: `shape:${t.id}:${p.shape}:${root}` }),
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
