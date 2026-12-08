// buildInterval and nameInterval: interval shapes on the neck (unit 4).
import { z } from 'zod';
import {
  INTERVAL_NAMES,
  degreeLabel,
  formatNote,
  interval,
  intervalLongName,
  intervalShapes,
  midi,
  midiAt,
  noteAt,
  transposeBy,
  type FretPos,
  type IntervalShape,
  type Note,
  type Tuning,
} from '../../theory';
import { pick, shuffle, type Rng } from '../rng';
import {
  ALL_STRINGS,
  cellsIn,
  fretsSchema,
  posKey,
  sortStrings,
  stringsSchema,
  type Generator,
} from './common';
import type { Board, Difficulty } from './types';

const intervalName = z.enum(INTERVAL_NAMES);

const intervalParams = z.strictObject({
  intervals: z.array(intervalName).min(1),
  strings: stringsSchema,
  frets: fretsSchema,
  /**
   * Crossing = root on string 3 or lower, target on string 2 or 1: the pair where the shape shifts
   * a fret in standard tuning (the B string). 'avoid' leaves those out, 'only' asks nothing else.
   * Only the G to B pair counts: in a tuning without it (FACGCE) crossing is ignored.
   */
  crossing: z.enum(['avoid', 'only', 'any']),
  /**
   * The shapes asked: how many strings the upper note sits above the root (0 = the same string).
   * Only roots with such a spot in the window are used, so a lesson can ask the shape it has just
   * taught. buildInterval still accepts the pitch anywhere on the board. Left out, any of 0 to 2.
   */
  stringsUp: z.array(z.number().int().min(0).max(2)).min(1).optional(),
});
type IntervalParams = z.infer<typeof intervalParams>;

// Every named interval up to the octave, one name per sound: the tritone is A4, so two dots on the
// neck always have exactly one right name among the options.
const ONE_NAME_EACH = INTERVAL_NAMES.filter((n) => n !== 'd5');

/** Section 9 drill table, "Intervals". */
function intervalLadder(d: Difficulty): Partial<IntervalParams> {
  const base = { strings: ALL_STRINGS, frets: [0, 12] as [number, number] };
  switch (d) {
    case 1:
      return { ...base, intervals: ['m2', 'M2'], crossing: 'avoid' };
    case 2:
      return { ...base, intervals: ['P4', 'P5', 'P8'], crossing: 'avoid' };
    case 3:
      return { ...base, intervals: ['m3', 'M3', 'm6', 'M6'], crossing: 'avoid' };
    case 4:
      return { ...base, intervals: ONE_NAME_EACH, crossing: 'avoid' };
    case 5:
      return { ...base, intervals: ONE_NAME_EACH, crossing: 'only' };
  }
}

const crosses = (root: FretPos, target: FretPos) => root.string >= 3 && target.string <= 2;

/** Strings 3 to 2 a major 3rd apart (G to B), the pair crossing is about. FACGCE has G to C. */
const hasBShift = (t: Tuning) =>
  midiAt(t, { string: 2, fret: 0 }) - midiAt(t, { string: 3, fret: 0 }) === 4;

type Candidate = { name: string; root: FretPos; shapes: IntervalShape[] };

/** Every root in the window with at least one target the params allow, for each interval. */
function candidates(t: Tuning, p: IntervalParams): Candidate[] {
  const strings = sortStrings(p.strings);
  const crossing = hasBShift(t) ? p.crossing : 'any';
  const out: Candidate[] = [];
  for (const name of new Set(p.intervals)) {
    for (const root of cellsIn(strings, p.frets)) {
      const shapes = intervalShapes(t, root, name, p.frets[1]).filter(
        ({ target }) =>
          strings.includes(target.string) &&
          target.fret >= p.frets[0] &&
          (p.stringsUp === undefined || p.stringsUp.includes(root.string - target.string)) &&
          (crossing === 'any' || crosses(root, target) === (crossing === 'only')),
      );
      if (shapes.length > 0) out.push({ name, root, shapes });
    }
  }
  if (out.length === 0) throw new Error('No interval fits this window');
  return out;
}

/** An interval first (so each is as likely), then a root that has room for it. */
function pickCandidate(t: Tuning, p: IntervalParams, rng: Rng): Candidate {
  const all = candidates(t, p);
  const name = pick(rng, [...new Set(all.map((c) => c.name))]);
  return pick(
    rng,
    all.filter((c) => c.name === name),
  );
}

const board = (t: Tuning, p: IntervalParams, labels: Board['labels']): Board => ({
  tuning: t.id,
  fretRange: p.frets,
  strings: sortStrings(p.strings),
  shown: [],
  labels,
});

/** "a half step", "a major 3rd", "an octave". */
export function spoken(name: string): string {
  if (name === 'm2') return 'a half step';
  if (name === 'M2') return 'a whole step';
  const long = intervalLongName(name);
  return /^[aeiou]/.test(long) ? `an ${long}` : `a ${long}`;
}

/** Accidentals in a name, plus one for E#, B#, Fb and Cb: the lower, the plainer. */
const oddness = (pc: string) => pc.length - 1 + (['E#', 'B#', 'Fb', 'Cb'].includes(pc) ? 1 : 0);

/**
 * The root's name that keeps both notes plain: a half step above G# is A, where Ab would give
 * Bbb; a major 3rd above Db is F, where C# would give E#.
 */
function plainPair(t: Tuning, root: FretPos, name: string): { rootNote: Note; targetNote: Note } {
  const pairs = (['auto', 'sharps', 'flats'] as const).map((accidentals) => {
    const rootNote = noteAt(t, root, { accidentals });
    return { rootNote, targetNote: transposeBy(rootNote, name) };
  });
  const cost = (p: (typeof pairs)[number]) => oddness(p.rootNote.pc) + oddness(p.targetNote.pc);
  return pairs.reduce((best, p) => (cost(p) < cost(best) ? p : best));
}

export const buildInterval: Generator<IntervalParams> = {
  id: 'buildInterval',
  produces: 'buildInterval',
  schema: intervalParams,
  defaults: intervalLadder,
  generate(p, t, rng, difficulty) {
    // The shapes near the root decide which roots fit the level (crossing); the answer is every
    // drawn spot with the right pitch, since the prompt names no string.
    const { name, root } = pickCandidate(t, p, rng);
    const { rootNote, targetNote } = plainPair(t, root, name);
    const pitch = midi(targetNote);
    const answer = cellsIn(sortStrings(p.strings), p.frets).filter((c) => midiAt(t, c) === pitch);
    return {
      id: `buildInterval:${t.id}:${posKey(root)}:${name}:s${sortStrings(p.strings).join('')}:f${p.frets.join('-')}:${p.crossing}`,
      type: 'buildInterval',
      prompt: `Tap ${spoken(name)} above this ${rootNote.pc}.`,
      payload: {
        board: { ...board(t, p, 'degrees'), shown: [{ ...root, degree: '1', name: rootNote.pc }] },
        mode: 'any',
        reveal: answer.map((c) => ({
          ...c,
          degree: degreeLabel(interval(name)),
          name: targetNote.pc,
        })),
      },
      answer,
      srsItemId: `interval:${name}`,
      difficulty,
      sound: { notes: [formatNote(rootNote), formatNote(targetNote)], mode: 'arp' },
    };
  },
};

/** Three wrong names that sound different from the right one and each other: the level's first. */
function intervalOptions(rng: Rng, right: string, preferred: readonly string[]) {
  const semis = (n: string) => interval(n).semitones;
  const taken = new Set([semis(right)]);
  const take = (pool: readonly string[], n: number) => {
    const fresh = shuffle(rng, pool).filter((x) => {
      // The tritone fills in only as the augmented 4th, the name the lessons teach.
      if (taken.has(semis(x)) || (x === 'd5' && !preferred.includes(x))) return false;
      taken.add(semis(x));
      return true;
    });
    return fresh.slice(0, n);
  };
  const first = take(preferred, 3);
  const rest = take(INTERVAL_NAMES, 3 - first.length);
  const options = shuffle(rng, [right, ...first, ...rest]);
  return { options: options.map(intervalLongName), answer: options.indexOf(right) };
}

export const nameInterval: Generator<IntervalParams> = {
  id: 'nameInterval',
  produces: 'nameInterval',
  schema: intervalParams,
  defaults: intervalLadder,
  generate(p, t, rng, difficulty) {
    const { name, root, shapes } = pickCandidate(t, p, rng);
    const { target } = pick(rng, shapes);
    const { rootNote, targetNote } = plainPair(t, root, name);
    const { options, answer } = intervalOptions(rng, name, p.intervals);
    return {
      id: `nameInterval:${t.id}:${posKey(root)}:${posKey(target)}:${options.join('|')}`,
      type: 'nameInterval',
      prompt: `What interval is it from ${rootNote.pc} up to the other note?`,
      payload: {
        options,
        board: {
          ...board(t, p, 'none'),
          shown: [
            { ...root, degree: '1' },
            { string: target.string, fret: target.fret },
          ],
        },
      },
      answer,
      srsItemId: `interval:${name}`,
      difficulty,
      sound: { notes: [formatNote(rootNote), formatNote(targetNote)], mode: 'arp' },
    };
  },
};
