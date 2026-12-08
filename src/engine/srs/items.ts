// SRS item ids and the questions they stand for (docs/PLAN.md F12.2, section 4). An id names one
// fact: "note:facgce:s6f5", "interval:M3", "key:G:IV", "scaleDegree:A:minorPent:b3",
// "shape:dropD:power:D". Notes and shapes depend on the tuning, so their ids carry it; the rest hold
// in any tuning. An id parses back to a generator call that asks about that same fact.
import {
  INTERVAL_NAMES,
  MAJOR_KEY_TONICS,
  MINOR_KEY_TONICS,
  SCALE_IDS,
  TUNINGS,
  TUNING_IDS,
  borrowedChords,
  diatonicSevenths,
  diatonicTriads,
  isPitchClass,
  scaleDegreeLabels,
  type FretPos,
  type IntervalName,
  type Key,
  type KeyMode,
  type PitchClass,
  type ScaleId,
  type Tuning,
  type TuningId,
} from '../../theory';
import { generateQuestion, type Difficulty, type GeneratorId, type Question } from '../generators';
import { pick, type Rng } from '../rng';

export type ItemRef =
  | { kind: 'note'; tuning: TuningId; pos: FretPos }
  | { kind: 'interval'; interval: IntervalName }
  | { kind: 'scaleDegree'; root: PitchClass; scale: ScaleId; degree: string }
  | { kind: 'keyChord'; tonic: PitchClass; mode: KeyMode; numeral: string }
  | { kind: 'shape'; tuning: TuningId; shape: 'power' | 'octave'; root: PitchClass };

/** Reviews ask at the middle level: the item pins what matters, the level fills in the rest. */
export const REVIEW_DIFFICULTY: Difficulty = 3;

const STRINGS = 6;
const LAST_FRET = 24;
const SHAPES = ['power', 'octave'] as const;

export function formatItemId(ref: ItemRef): string {
  switch (ref.kind) {
    case 'note':
      return `note:${ref.tuning}:s${ref.pos.string}f${ref.pos.fret}`;
    case 'interval':
      return `interval:${ref.interval}`;
    case 'scaleDegree':
      return `scaleDegree:${ref.root}:${ref.scale}:${ref.degree}`;
    case 'keyChord':
      return `key:${ref.tonic}${ref.mode === 'minor' ? 'm' : ''}:${ref.numeral}`;
    case 'shape':
      return `shape:${ref.tuning}:${ref.shape}:${ref.root}`;
  }
}

const isOneOf = <T extends string>(list: readonly T[], value: string): value is T =>
  (list as readonly string[]).includes(value);

/** The numerals a key's chord questions can ask about (section 9: triads, 7ths, borrowed). */
const keyNumerals = (k: Key): string[] =>
  [
    ...diatonicTriads(k),
    ...diatonicSevenths(k),
    ...(k.mode === 'major' ? borrowedChords(k.tonic) : []),
  ].map((c) => c.numeral);

const TONICS: Record<KeyMode, readonly PitchClass[]> = {
  major: MAJOR_KEY_TONICS,
  minor: MINOR_KEY_TONICS,
};

function parseKey(text: string): Key | null {
  const minor = text.endsWith('m');
  const tonic = minor ? text.slice(0, -1) : text;
  const mode: KeyMode = minor ? 'minor' : 'major';
  return isOneOf(TONICS[mode], tonic) ? { tonic, mode } : null;
}

function parsePos(text: string): FretPos | null {
  // One spelling per position: no leading zeros, so an id never has a twin.
  const m = /^s([1-9])f(0|[1-9]\d?)$/.exec(text);
  if (!m) return null;
  const pos = { string: Number(m[1]), fret: Number(m[2]) };
  return pos.string <= STRINGS && pos.fret <= LAST_FRET ? pos : null;
}

/** The item an id names, or null if it is not a well-formed id of a known kind. */
export function parseItemId(id: string): ItemRef | null {
  const [prefix, ...parts] = id.split(':');
  switch (prefix) {
    case 'note': {
      const [tuning = '', where = ''] = parts;
      const pos = parsePos(where);
      if (parts.length !== 2 || !isOneOf(TUNING_IDS, tuning) || !pos) return null;
      return { kind: 'note', tuning, pos };
    }
    case 'interval': {
      const [interval = ''] = parts;
      if (parts.length !== 1 || !isOneOf(INTERVAL_NAMES, interval)) return null;
      return { kind: 'interval', interval };
    }
    case 'scaleDegree': {
      const [root = '', scale = '', degree = ''] = parts;
      if (parts.length !== 3 || !isPitchClass(root) || !isOneOf(SCALE_IDS, scale)) return null;
      if (!scaleDegreeLabels(scale).includes(degree)) return null;
      return { kind: 'scaleDegree', root, scale, degree };
    }
    case 'key': {
      const [keyText = '', numeral = ''] = parts;
      const key = parts.length === 2 ? parseKey(keyText) : null;
      if (!key || !keyNumerals(key).includes(numeral)) return null;
      return { kind: 'keyChord', tonic: key.tonic, mode: key.mode, numeral };
    }
    case 'shape': {
      const [tuning = '', shape = '', root = ''] = parts;
      if (parts.length !== 3 || !isOneOf(TUNING_IDS, tuning) || !isOneOf(SHAPES, shape)) {
        return null;
      }
      if (!isPitchClass(root)) return null;
      return { kind: 'shape', tuning, shape, root };
    }
    default:
      return null;
  }
}

/** The tuning a note or shape item belongs to; null for facts that hold in every tuning. */
export function itemTuning(id: string): TuningId | null {
  const ref = parseItemId(id);
  return ref && (ref.kind === 'note' || ref.kind === 'shape') ? ref.tuning : null;
}

export type ItemCall = { generator: GeneratorId; params: Record<string, unknown> };

/**
 * The generator and params that ask about exactly this item. An interval can be asked both ways
 * (tap it, or name it); with an rng one is picked, without it the naming one.
 */
export function itemCall(ref: ItemRef, rng?: Rng): ItemCall {
  switch (ref.kind) {
    case 'note':
      // One string and one fret: the only note the question can ask about.
      return {
        generator: 'nameNote',
        params: {
          strings: [ref.pos.string],
          frets: [ref.pos.fret, ref.pos.fret],
          oneString: false,
          naturalsOnly: false,
        },
      };
    case 'interval': {
      const both: GeneratorId[] = ['nameInterval', 'buildInterval'];
      return {
        generator: rng ? pick(rng, both) : 'nameInterval',
        params: { intervals: [ref.interval], crossing: 'any' },
      };
    }
    case 'scaleDegree':
      return {
        generator: 'scaleDegree',
        params: {
          roots: [ref.root],
          scales: [ref.scale],
          degrees: [scaleDegreeLabels(ref.scale).indexOf(ref.degree) + 1],
          ask: 'both',
        },
      };
    case 'keyChord': {
      const key = { tonic: ref.tonic, mode: ref.mode };
      return {
        generator: 'keyQuestion',
        params: {
          kinds: ['chordOf', 'numeralOf'],
          modes: [ref.mode],
          tonics: [ref.tonic],
          numerals: [ref.numeral],
          sevenths: diatonicSevenths(key).some((c) => c.numeral === ref.numeral),
          borrowed:
            ref.mode === 'major' &&
            borrowedChords(ref.tonic).some((c) => c.numeral === ref.numeral),
        },
      };
    }
    case 'shape':
      return { generator: 'placeShape', params: { shape: ref.shape, roots: [ref.root] } };
  }
}

/**
 * A question about the item, or null if the id can't be read. Notes and shapes are asked in the
 * tuning their id names; everything else in `tuning`, the one played now. A review asks at
 * REVIEW_DIFFICULTY; the refill round asks easier.
 */
export function itemQuestion(
  id: string,
  tuning: Tuning,
  rng: Rng,
  difficulty: Difficulty = REVIEW_DIFFICULTY,
): Question | null {
  const ref = parseItemId(id);
  if (!ref) return null;
  const { generator, params } = itemCall(ref, rng);
  const t = ref.kind === 'note' || ref.kind === 'shape' ? TUNINGS[ref.tuning] : tuning;
  return generateQuestion(generator, params, t, rng, difficulty);
}
