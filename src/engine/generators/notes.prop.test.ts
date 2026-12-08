import { fc, test } from '@fast-check/vitest';
import { expect } from 'vitest';
import {
  TUNINGS,
  TUNING_IDS,
  chroma,
  midiAt,
  noteAt,
  positionsOf,
  stepLetter,
  type FretPos,
  type Letter,
  type PitchClass,
} from '../../theory';
import { createRng } from '../rng';
import { generateQuestion } from './registry';
import type { Difficulty, Question } from './types';

const tuning = fc.constantFrom(...TUNING_IDS).map((id) => TUNINGS[id]);
const seed = fc.integer();
const difficulty = fc.constantFrom<Difficulty>(1, 2, 3, 4, 5);
const strings = fc.subarray([1, 2, 3, 4, 5, 6], { minLength: 1 });
const frets = fc
  .tuple(fc.integer({ min: 0, max: 24 }), fc.integer({ min: 0, max: 24 }))
  .map(([a, b]) => [Math.min(a, b), Math.max(a, b)] as [number, number]);
const params = fc.record({
  strings,
  frets,
  naturalsOnly: fc.boolean(),
  oneString: fc.boolean(),
  accidentals: fc.constantFrom('sharps', 'flats', 'auto'),
});
type Params = typeof params extends fc.Arbitrary<infer P> ? P : never;

/** findOctave has no oneString param: it always asks across the strings given. */
const withoutOneString = (ps: Params) => ({
  strings: ps.strings,
  frets: ps.frets,
  naturalsOnly: ps.naturalsOnly,
  accidentals: ps.accidentals,
});

const isNatural = (pc: PitchClass) => pc.length === 1;
const inWindow = (p: FretPos, ps: Params) =>
  ps.strings.includes(p.string) && p.fret >= ps.frets[0] && p.fret <= ps.frets[1];

/** Every cell in the window. */
function cells(ps: Params) {
  const out: FretPos[] = [];
  for (const string of ps.strings)
    for (let fret = ps.frets[0]; fret <= ps.frets[1]; fret++) out.push({ string, fret });
  return out;
}
const naturalAt = (t: (typeof TUNINGS)['standard'], p: FretPos) =>
  [0, 2, 4, 5, 7, 9, 11].includes(chroma(noteAt(t, p).pc));

/** Runs the generator, or checks it refused a window with nothing to ask about. */
function generateOrRefuse(
  id: 'findNote' | 'nameNote',
  ps: Params,
  t: (typeof TUNINGS)['standard'],
  s: number,
  d: Difficulty,
): Question | null {
  const possible = cells(ps).some((p) => !ps.naturalsOnly || naturalAt(t, p));
  if (!possible) {
    expect(() => generateQuestion(id, ps, t, createRng(s), d)).toThrow();
    return null;
  }
  return generateQuestion(id, ps, t, createRng(s), d);
}

test.prop([tuning, params, seed, difficulty])(
  'findNote answers exactly the target note inside the strings and frets asked',
  (t, ps, s, d) => {
    const q = generateOrRefuse('findNote', ps, t, s, d);
    if (!q || q.type !== 'findNote') return;
    const pc = q.payload.reveal[0]!.name!;
    if (ps.naturalsOnly) expect(isNatural(pc)).toBe(true);
    const board = q.payload.board;
    for (const string of board.strings) expect(ps.strings).toContain(string);
    if (ps.oneString) expect(board.strings).toHaveLength(1);
    const expected = positionsOf(pc, t, ps.frets).filter((p) => board.strings.includes(p.string));
    expect(q.answer).toHaveLength(expected.length);
    for (const p of q.answer) {
      expect(inWindow(p, ps)).toBe(true);
      expect(chroma(noteAt(t, p).pc)).toBe(chroma(pc));
    }
  },
);

test.prop([tuning, params, seed, difficulty])(
  "nameNote's right option is the note under the dot, and the dot is inside the window",
  (t, ps, s, d) => {
    const q = generateOrRefuse('nameNote', ps, t, s, d);
    if (!q || q.type !== 'nameNote') return;
    const pos = q.payload.board!.shown[0]!;
    expect(inWindow(pos, ps)).toBe(true);
    const right = q.payload.options[q.answer] as PitchClass;
    expect(chroma(right)).toBe(chroma(noteAt(t, pos).pc));
    if (ps.naturalsOnly)
      for (const o of q.payload.options) expect(isNatural(o as PitchClass)).toBe(true);
    expect(new Set(q.payload.options.map((o) => chroma(o as PitchClass))).size).toBe(4);
  },
);

test.prop([tuning, params, seed, difficulty])(
  'findOctave answers only spots exactly one octave from the shown note, inside the window',
  (t, ps, s, d) => {
    let q: Question;
    try {
      q = generateQuestion('findOctave', withoutOneString(ps), t, createRng(s), d);
    } catch (e) {
      // Refusing is right only when no note in the window has an octave in it.
      const has = cells(ps).some(
        (p) =>
          (!ps.naturalsOnly || naturalAt(t, p)) &&
          cells(ps).some((o) => Math.abs(midiAt(t, o) - midiAt(t, p)) === 12),
      );
      expect(has, String(e)).toBe(false);
      return;
    }
    if (q.type !== 'findNote') throw new Error(q.type);
    const shown = q.payload.board.shown[0]!;
    expect(inWindow(shown, ps)).toBe(true);
    if (ps.naturalsOnly) expect(isNatural(shown.name!)).toBe(true);
    expect(q.answer.length).toBeGreaterThan(0);
    for (const p of q.answer) {
      expect(inWindow(p, ps)).toBe(true);
      expect(Math.abs(midiAt(t, p) - midiAt(t, shown))).toBe(12);
    }
  },
);

test.prop([
  seed,
  difficulty,
  fc.integer({ min: 1, max: 6 }),
  fc.constantFrom('up', 'down', 'both'),
])("alphabetStep's letters answer always follows the alphabet", (s, d, maxStep, direction) => {
  const q = generateQuestion(
    'alphabetStep',
    { mode: 'letters', steps: [1, maxStep], direction },
    TUNINGS.standard,
    createRng(s),
    d,
  );
  if (q.type !== 'multipleChoice') throw new Error(q.type);
  const one = /^What letter comes (after|before) ([A-G])\?$/.exec(q.prompt);
  const many = /^What letter is (\d) (after|before) ([A-G])\?$/.exec(q.prompt);
  const [start, steps, dir] = one
    ? [one[2] as Letter, 1, one[1]]
    : [many![3] as Letter, Number(many![1]), many![2]];
  expect(steps).toBeLessThanOrEqual(maxStep);
  if (direction === 'up') expect(dir).toBe('after');
  if (direction === 'down') expect(dir).toBe('before');
  expect(q.payload.options[q.answer]).toBe(stepLetter(start, dir === 'after' ? steps : -steps));
});

test.prop([seed, difficulty, tuning])(
  "enharmonic's answer is always the same sound under another letter",
  (s, d, t) => {
    const q = generateQuestion('enharmonic', {}, t, createRng(s), d);
    if (q.type !== 'multipleChoice') throw new Error(q.type);
    const pc = /as (\S+)\?$/.exec(q.prompt)![1] as PitchClass;
    const right = q.payload.options[q.answer] as PitchClass;
    expect(chroma(right)).toBe(chroma(pc));
    expect(right[0]).not.toBe(pc[0]);
  },
);

test.prop([tuning, params, seed, difficulty])(
  'with accidentalsOnly, nameNote and findNote never ask about a natural note',
  (t, ps, s, d) => {
    const accidental = { ...ps, naturalsOnly: false, accidentalsOnly: true };
    if (cells(ps).every((p) => naturalAt(t, p))) {
      expect(() => generateQuestion('nameNote', accidental, t, createRng(s), d)).toThrow(
        /no note/i,
      );
      expect(() => generateQuestion('findNote', accidental, t, createRng(s), d)).toThrow(
        /no note/i,
      );
      return;
    }
    const named = generateQuestion('nameNote', accidental, t, createRng(s), d);
    if (named.type !== 'nameNote') throw new Error(named.type);
    expect(naturalAt(t, named.payload.board!.shown[0]!)).toBe(false);

    const found = generateQuestion('findNote', accidental, t, createRng(s), d);
    if (found.type !== 'findNote') throw new Error(found.type);
    for (const p of found.answer) expect(naturalAt(t, p)).toBe(false);
  },
);

const onlyFrets = fc.uniqueArray(fc.integer({ min: 0, max: 24 }), { minLength: 1, maxLength: 5 });

test.prop([tuning, params, onlyFrets, seed, difficulty])(
  'with onlyFrets, nameNote and findNote ask about a note on one of those frets',
  (t, ps, only, s, d) => {
    const askable = cells(ps).filter(
      (p) => only.includes(p.fret) && (!ps.naturalsOnly || naturalAt(t, p)),
    );
    const withOnly = { ...ps, onlyFrets: only };
    if (askable.length === 0) {
      expect(() => generateQuestion('nameNote', withOnly, t, createRng(s), d)).toThrow(/no note/i);
      expect(() => generateQuestion('findNote', withOnly, t, createRng(s), d)).toThrow(/no note/i);
      return;
    }
    const named = generateQuestion('nameNote', withOnly, t, createRng(s), d);
    if (named.type !== 'nameNote') throw new Error(named.type);
    const dot = named.payload.board!.shown[0]!;
    expect(only).toContain(dot.fret);
    expect(inWindow(dot, ps)).toBe(true);

    const found = generateQuestion('findNote', withOnly, t, createRng(s), d);
    if (found.type !== 'findNote') throw new Error(found.type);
    const pc = chroma(found.payload.reveal[0]!.name!);
    expect(found.answer.filter((p) => only.includes(p.fret)).length).toBeGreaterThan(0);
    for (const p of found.answer) expect(chroma(noteAt(t, p).pc)).toBe(pc);
  },
);

const wantedNote = fc.constantFrom<PitchClass>(
  ...(['C', 'C#', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const),
);

test.prop([
  tuning,
  params,
  wantedNote,
  fc.option(onlyFrets, { nil: undefined }),
  fc.boolean(),
  seed,
  difficulty,
])(
  'with a note, findNote wants every spot of it on the strings it asks about, or refuses',
  (t, ps, wanted, only, accidentalsOnly, s, d) => {
    const allowed = cells(ps).filter(
      (p) =>
        chroma(noteAt(t, p).pc) === chroma(wanted) &&
        (only?.includes(p.fret) ?? true) &&
        (!ps.naturalsOnly || naturalAt(t, p)) &&
        (!accidentalsOnly || !naturalAt(t, p)),
    );
    const pinned = { ...ps, note: wanted, accidentalsOnly, ...(only && { onlyFrets: only }) };
    if (allowed.length === 0) {
      expect(() => generateQuestion('findNote', pinned, t, createRng(s), d)).toThrow(/no note/i);
      return;
    }
    const q = generateQuestion('findNote', pinned, t, createRng(s), d);
    if (q.type !== 'findNote') throw new Error(q.type);
    const asked = q.payload.board.strings;
    if (ps.oneString) {
      expect(asked).toHaveLength(1);
      expect(allowed.map((p) => p.string)).toContain(asked[0]);
    } else {
      expect(asked).toEqual([...ps.strings].sort((a, b) => a - b));
    }
    const everywhere = positionsOf(wanted, t, ps.frets).filter((p) => asked.includes(p.string));
    expect(q.answer).toEqual(everywhere);
    expect(q.payload.reveal.map((m) => m.name)).toEqual(everywhere.map(() => wanted));
  },
);
