// spellChord, keyQuestion and keyFromNotes: chords, keys and the circle of fifths (units 5, 7, 8, 10, 11).
import { z } from 'zod';
import {
  CHORD_QUALITIES,
  FLAT_NAMES,
  MAJOR_KEY_TONICS,
  MINOR_KEY_TONICS,
  SHARP_NAMES,
  borrowedChords,
  chordName,
  chordNotes,
  chroma,
  diatonicSevenths,
  diatonicTriads,
  keyName,
  keyScale,
  keySignature,
  relativeKey,
  spellChroma,
  type ChordQuality,
  type DiatonicChord,
  type Key,
  type KeyMode,
  type PitchClass,
} from '../../theory';
import { int, pick, sample, shuffle, type Rng } from '../rng';
import {
  arp,
  chord,
  countRangeSchema,
  pitchClassSchema,
  voice,
  withDistractors,
  type Generator,
} from './common';
import type { ChoiceQuestion, Difficulty } from './types';

const quality = z.enum(CHORD_QUALITIES as [ChordQuality, ...ChordQuality[]]);
const mode = z.enum(['major', 'minor']);
const EVERYDAY = new Set<PitchClass>([...SHARP_NAMES, ...FLAT_NAMES]);
/** At most one sharp or flat per note: no Ebb or F## in a drill. */
const plain = (notes: readonly PitchClass[]) => notes.every((pc) => pc.length <= 2);

// ---------- spellChord ----------

const chordParams = z.strictObject({
  roots: z.array(pitchClassSchema).min(1),
  qualities: z.array(quality).min(1),
  /** Wrong chips: the notes other chords on the same root would use first (C# in A minor). */
  distractors: z.number().int().min(0).max(4),
});
type ChordParams = z.infer<typeof chordParams>;

const COMMON_ROOTS: PitchClass[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B', 'Bb', 'Eb'];
const MORE_ROOTS: PitchClass[] = [...COMMON_ROOTS, 'F#', 'C#', 'Ab'];

/** Section 9 drill table, "Chords and keys". */
function chordLadder(d: Difficulty): Partial<ChordParams> {
  switch (d) {
    case 1:
      return { roots: COMMON_ROOTS, qualities: ['maj'], distractors: 1 };
    case 2:
      return { roots: COMMON_ROOTS, qualities: ['min', 'dim'], distractors: 2 };
    case 3:
      return { roots: COMMON_ROOTS, qualities: ['maj', 'min', 'dim'], distractors: 2 };
    case 4:
      return { roots: MORE_ROOTS, qualities: ['maj', 'min', 'dim'], distractors: 2 };
    case 5:
      return { roots: MORE_ROOTS, qualities: ['maj7', 'min7', '7', 'm7b5'], distractors: 3 };
  }
}

function safeChord(root: PitchClass, q: ChordQuality): PitchClass[] | null {
  try {
    const notes = chordNotes(root, q);
    return plain(notes) ? notes : null;
  } catch {
    return null;
  }
}

/** Wrong chips: near misses from other chords on the root, then any other sound. */
function chordTraps(rng: Rng, root: PitchClass, notes: readonly PitchClass[], n: number) {
  const tones = new Set(notes.map(chroma));
  const near = [
    ...new Set(
      CHORD_QUALITIES.flatMap((q) => safeChord(root, q) ?? []).filter(
        (pc) => EVERYDAY.has(pc) && !tones.has(chroma(pc)),
      ),
    ),
  ];
  const picked = sample(rng, near, Math.min(n, near.length));
  const used = new Set([...tones, ...picked.map(chroma)]);
  const rest = Array.from({ length: 12 }, (_, c) => c)
    .filter((c) => !used.has(c))
    .map((c) => spellChroma(c, { accidentals: 'auto' }));
  return [...picked, ...sample(rng, rest, n - picked.length)];
}

export const spellChord: Generator<ChordParams> = {
  id: 'spellChord',
  produces: 'spellChord',
  schema: chordParams,
  defaults: chordLadder,
  generate(p, _t, rng, difficulty) {
    const pairs = [...new Set(p.qualities)].flatMap((q) =>
      [...new Set(p.roots)].flatMap((root) => {
        const notes = safeChord(root, q);
        return notes ? [{ q, root, notes }] : [];
      }),
    );
    if (pairs.length === 0) throw new Error('No chord these roots can spell');
    const q = pick(rng, [...new Set(pairs.map((x) => x.q))]);
    const { root, notes } = pick(
      rng,
      pairs.filter((x) => x.q === q),
    );
    const chips = shuffle(rng, [...notes, ...chordTraps(rng, root, notes, p.distractors)]);
    return {
      id: `spellChord:${root}:${q}:${chips.join('|')}`,
      type: 'spellChord',
      prompt: `Pick the notes of ${chordName(root, q)}.`,
      payload: { chips },
      answer: notes,
      difficulty,
      sound: chord(voice(notes, 3)),
    };
  },
};

// ---------- keys ----------

const KEYS_OF: Record<KeyMode, readonly PitchClass[]> = {
  major: MAJOR_KEY_TONICS,
  minor: MINOR_KEY_TONICS,
};
const allKeys = (m: KeyMode): Key[] => KEYS_OF[m].map((tonic) => ({ tonic, mode: m }));

/** The keys from the params that have a key signature (G# major doesn't). */
function keyPool(modes: readonly KeyMode[], tonics: readonly PitchClass[]): Key[] {
  const pool = [...new Set(modes)].flatMap((m) =>
    [...new Set(tonics)].filter((t) => KEYS_OF[m].includes(t)).map((tonic) => ({ tonic, mode: m })),
  );
  if (pool.length === 0) throw new Error('No key with a signature among these tonics');
  return pool;
}

const keyKinds = z.enum(['chordOf', 'numeralOf', 'signature', 'relative']);
const keyParams = z.strictObject({
  kinds: z.array(keyKinds).min(1),
  modes: z.array(mode).min(1),
  tonics: z.array(pitchClassSchema).min(1),
  /** Ask about the diatonic 7th chords too. */
  sevenths: z.boolean(),
  /** Ask about bVI and bVII in major keys. */
  borrowed: z.boolean(),
  /** Ask chordOf and numeralOf about these numerals only (a review of one SRS item, F12.2). */
  numerals: z.array(z.string().min(1)).min(1).optional(),
});
type KeyParams = z.infer<typeof keyParams>;

const EASY_MAJORS: PitchClass[] = ['C', 'G', 'D', 'A', 'E', 'F', 'Bb'];
const COMMON_MINORS: PitchClass[] = ['A', 'E', 'B', 'F#', 'C#', 'D', 'G', 'C', 'F'];
const ALL_KINDS = keyKinds.options;

function keyLadder(d: Difficulty): Partial<KeyParams> {
  const plainChords = { sevenths: false, borrowed: false };
  switch (d) {
    case 1:
      return { ...plainChords, kinds: ['chordOf'], modes: ['major'], tonics: ['C', 'G', 'D', 'F'] };
    case 2:
      return {
        ...plainChords,
        kinds: ['chordOf', 'numeralOf', 'signature'],
        modes: ['major'],
        tonics: EASY_MAJORS,
      };
    case 3:
      return { ...plainChords, kinds: ALL_KINDS, modes: ['major'], tonics: [...MAJOR_KEY_TONICS] };
    case 4:
      return { ...plainChords, kinds: ALL_KINDS, modes: ['minor'], tonics: COMMON_MINORS };
    case 5:
      return {
        kinds: ALL_KINDS,
        modes: ['major', 'minor'],
        tonics: [...new Set([...EASY_MAJORS, ...COMMON_MINORS])],
        sevenths: true,
        borrowed: true,
      };
  }
}

const srsKey = (k: Key, numeral: string) =>
  `key:${k.tonic}${k.mode === 'minor' ? 'm' : ''}:${numeral}`;

function chordQuestion(
  p: KeyParams,
  k: Key,
  kind: 'chordOf' | 'numeralOf',
  rng: Rng,
  difficulty: Difficulty,
): ChoiceQuestion {
  const triads = [
    ...diatonicTriads(k),
    ...(p.borrowed && k.mode === 'major' ? borrowedChords(k.tonic) : []),
  ];
  const wanted = (x: DiatonicChord) => p.numerals?.includes(x.numeral) ?? true;
  const families = (p.sevenths ? [triads, diatonicSevenths(k)] : [triads]).filter((f) =>
    f.some(wanted),
  );
  if (families.length === 0) {
    throw new Error(`No chord in ${keyName(k)} has the numerals ${p.numerals!.join(', ')}`);
  }
  const family = pick(rng, families);
  // The other chords of the family stay as the wrong answers.
  const c: DiatonicChord = pick(rng, family.filter(wanted));
  const field = kind === 'chordOf' ? 'symbol' : 'numeral';
  const { options, answer } = withDistractors(
    rng,
    c[field],
    family.map((x) => x[field]),
  );
  return {
    id: `keyQuestion:${kind}:${keyName(k)}:${c.numeral}:${options.join('|')}`,
    type: 'keyQuestion',
    prompt:
      kind === 'chordOf'
        ? `What is the ${c.numeral} chord in ${keyName(k)}?`
        : `In ${keyName(k)}, which numeral is ${c.symbol}?`,
    payload: { options },
    answer,
    srsItemId: srsKey(k, c.numeral),
    difficulty,
    sound: chord(voice(c.notes, 3)),
  };
}

const tonicChord = (k: Key) => chord(voice(diatonicTriads(k)[0]!.notes, 3));

function signatureQuestion(k: Key, rng: Rng, difficulty: Difficulty): ChoiceQuestion {
  const { count, type } = keySignature(k);
  const what =
    count === 0 ? 'no sharps or flats' : `${count} ${count === 1 ? type.slice(0, -1) : type}`;
  // 15 signatures for 15 keys of a mode: every other key has a different one.
  const { options, answer } = withDistractors(rng, keyName(k), allKeys(k.mode).map(keyName));
  return {
    id: `keyQuestion:signature:${keyName(k)}:${options.join('|')}`,
    type: 'keyQuestion',
    prompt: `Which ${k.mode} key has ${what}?`,
    payload: { options },
    answer,
    difficulty,
    sound: tonicChord(k),
  };
}

function relativeQuestion(k: Key, rng: Rng, difficulty: Difficulty): ChoiceQuestion {
  const r = relativeKey(k);
  const { options, answer } = withDistractors(rng, r, allKeys(r.mode), (x) => chroma(x.tonic));
  const names = options.map(keyName);
  return {
    id: `keyQuestion:relative:${keyName(k)}:${names.join('|')}`,
    type: 'keyQuestion',
    prompt: `What is the relative ${r.mode} of ${keyName(k)}?`,
    payload: { options: names },
    answer,
    difficulty,
    sound: tonicChord(r),
  };
}

export const keyQuestion: Generator<KeyParams> = {
  id: 'keyQuestion',
  produces: 'keyQuestion',
  schema: keyParams,
  defaults: keyLadder,
  generate(p, _t, rng, difficulty) {
    const kind = pick(rng, [...new Set(p.kinds)]);
    const k = pick(rng, keyPool(p.modes, p.tonics));
    if (kind === 'signature') return signatureQuestion(k, rng, difficulty);
    if (kind === 'relative') return relativeQuestion(k, rng, difficulty);
    return chordQuestion(p, k, kind, rng, difficulty);
  },
};

// ---------- keyFromNotes ----------

const fromNotesParams = z.strictObject({
  modes: z.array(mode).min(1),
  tonics: z.array(pitchClassSchema).min(1),
  /** How many of the key's notes to show. */
  notes: countRangeSchema(3, 7),
});
type FromNotesParams = z.infer<typeof fromNotesParams>;

function fromNotesLadder(d: Difficulty): Partial<FromNotesParams> {
  switch (d) {
    case 1:
      return { modes: ['major'], tonics: EASY_MAJORS, notes: [6, 6] };
    case 2:
      return { modes: ['major'], tonics: EASY_MAJORS, notes: [5, 5] };
    case 3:
      return {
        modes: ['major'],
        tonics: ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'F', 'Bb', 'Eb', 'Ab', 'Db'],
        notes: [5, 5],
      };
    case 4:
      return { modes: ['minor'], tonics: COMMON_MINORS, notes: [5, 6] };
    case 5:
      return {
        modes: ['major', 'minor'],
        tonics: [...new Set([...EASY_MAJORS, ...COMMON_MINORS])],
        notes: [4, 5],
      };
  }
}

export const keyFromNotes: Generator<FromNotesParams> = {
  id: 'keyFromNotes',
  produces: 'keyQuestion',
  schema: fromNotesParams,
  defaults: fromNotesLadder,
  generate(p, _t, rng, difficulty) {
    const k = pick(rng, keyPool(p.modes, p.tonics));
    const scale = keyScale(k);
    const order = shuffle(rng, scale);
    // Same mode only: the relative key has the same notes, so it can never be a wrong option.
    const others = allKeys(k.mode).filter((x) => chroma(x.tonic) !== chroma(k.tonic));
    const given = order.slice(0, int(rng, ...p.notes));
    // Three notes of a key already rule out most of the other eleven, so there are always three
    // wrong keys that miss a note: the right one is the only option that has them all.
    const misses = (x: Key) => {
      const theirs = keyScale(x).map(chroma);
      return given.some((pc) => !theirs.includes(chroma(pc)));
    };
    const { options, answer } = withDistractors(rng, k, others.filter(misses), (x) =>
      chroma(x.tonic),
    );
    const names = options.map(keyName);
    const inScaleOrder = scale.filter((pc) => given.includes(pc));
    return {
      id: `keyFromNotes:${keyName(k)}:${given.join(',')}:${names.join('|')}`,
      type: 'keyQuestion',
      prompt: 'Which key has all of these notes?',
      payload: { options: names, notes: given },
      answer,
      difficulty,
      sound: arp(voice(inScaleOrder, 3)),
    };
  },
};
