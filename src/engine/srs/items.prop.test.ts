import { fc, test } from '@fast-check/vitest';
import { describe, expect } from 'vitest';
import {
  INTERVAL_NAMES,
  MAJOR_KEY_TONICS,
  MINOR_KEY_TONICS,
  SCALE_IDS,
  TUNINGS,
  TUNING_IDS,
  borrowedChords,
  chroma,
  diatonicSevenths,
  diatonicTriads,
  noteAt,
  scaleDegreeLabels,
  type Key,
  type PitchClass,
} from '../../theory';
import {
  DIFFICULTIES,
  generateQuestion,
  isChoiceQuestion,
  isTapQuestion,
  type GeneratorId,
  type Question,
} from '../generators';
import { NATURAL_NAMES, noteNames } from '../generators/common';
import { createRng } from '../rng';
import { formatItemId, itemQuestion, parseItemId, type ItemRef } from './items';

// docs/PLAN.md F12.2 and section 10: every item id reads back to the item it was written from,
// and every item kind yields a valid question about that same item.

const tuningArb = fc.constantFrom(...TUNING_IDS);
const ROOTS: PitchClass[] = [
  ...new Set([...NATURAL_NAMES, ...noteNames('sharps'), ...noteNames('flats')]),
];

const numerals = (k: Key) =>
  [
    ...diatonicTriads(k),
    ...diatonicSevenths(k),
    ...(k.mode === 'major' ? borrowedChords(k.tonic) : []),
  ].map((c) => c.numeral);

const keyRefArb: fc.Arbitrary<ItemRef> = fc
  .constantFrom<Key['mode']>('major', 'minor')
  .chain((mode) =>
    fc
      .constantFrom(...(mode === 'major' ? MAJOR_KEY_TONICS : MINOR_KEY_TONICS))
      .chain((tonic) =>
        fc
          .constantFrom(...numerals({ tonic, mode }))
          .map((numeral): ItemRef => ({ kind: 'keyChord', tonic, mode, numeral })),
      ),
  );

/** Refs that every generator can ask about, whatever the tuning. */
const askableRefArb: fc.Arbitrary<ItemRef> = fc.oneof(
  fc
    .record({
      tuning: tuningArb,
      string: fc.integer({ min: 1, max: 6 }),
      fret: fc.integer({ min: 0, max: 24 }),
    })
    .map(({ tuning, string, fret }): ItemRef => ({ kind: 'note', tuning, pos: { string, fret } })),
  fc.constantFrom(...INTERVAL_NAMES).map((interval): ItemRef => ({ kind: 'interval', interval })),
  keyRefArb,
  fc
    .record({
      tuning: tuningArb,
      shape: fc.constantFrom('power' as const, 'octave' as const),
      root: fc.constantFrom(...ROOTS),
    })
    .map((r): ItemRef => ({ kind: 'shape', ...r })),
);

/** Any well-formed ref, scale degrees included (some roots can't spell some scales). */
const refArb: fc.Arbitrary<ItemRef> = fc.oneof(
  askableRefArb,
  fc.constantFrom(...SCALE_IDS).chain((scale) =>
    fc
      .record({
        root: fc.constantFrom(...ROOTS),
        degree: fc.constantFrom(...scaleDegreeLabels(scale)),
      })
      .map((r): ItemRef => ({ kind: 'scaleDegree', scale, ...r })),
  ),
);

/** The generators that write item ids, and so the ids the app really stores. */
const WRITERS: GeneratorId[] = [
  'nameNote',
  'buildInterval',
  'nameInterval',
  'scaleDegree',
  'keyQuestion',
  'placeShape',
];

function expectValid(q: Question | null, id: string) {
  expect(q, id).not.toBeNull();
  expect(q!.srsItemId).toBe(id);
  if (isChoiceQuestion(q!)) {
    expect(q!.answer).toBeGreaterThanOrEqual(0);
    expect(q!.answer).toBeLessThan(q!.payload.options.length);
  }
  if (isTapQuestion(q!)) expect(q!.answer.length).toBeGreaterThan(0);
}

describe('item ids', () => {
  test.prop([refArb])('read back to the item they were written from', (ref) => {
    expect(parseItemId(formatItemId(ref))).toEqual(ref);
  });

  test.prop([
    fc.constantFrom(...WRITERS),
    fc.constantFrom(...DIFFICULTIES),
    tuningArb,
    fc.integer(),
  ])('every id a generator writes reads back to itself', (generator, difficulty, tuning, seed) => {
    const q = generateQuestion(generator, {}, TUNINGS[tuning], createRng(seed), difficulty);
    fc.pre(q.srsItemId !== undefined);
    const ref = parseItemId(q.srsItemId!);
    expect(ref, q.srsItemId).not.toBeNull();
    expect(formatItemId(ref!)).toBe(q.srsItemId);
  });
});

describe('every item kind yields a valid question', () => {
  test.prop([askableRefArb, tuningArb, fc.integer()])(
    'about the same item, for any note, interval, key chord or shape',
    (ref, tuning, seed) => {
      const id = formatItemId(ref);
      expectValid(itemQuestion(id, TUNINGS[tuning], createRng(seed)), id);
    },
  );

  test.prop([
    fc.constantFrom(...WRITERS),
    fc.constantFrom(...DIFFICULTIES),
    tuningArb,
    fc.integer(),
    fc.integer(),
  ])(
    'for every item a generator writes, scale degrees included',
    (generator, difficulty, tuning, seed, again) => {
      const asked = generateQuestion(generator, {}, TUNINGS[tuning], createRng(seed), difficulty);
      fc.pre(asked.srsItemId !== undefined);
      const id = asked.srsItemId!;
      expectValid(itemQuestion(id, TUNINGS[tuning], createRng(again)), id);
    },
  );

  test.prop([
    tuningArb,
    fc.integer({ min: 1, max: 6 }),
    fc.integer({ min: 0, max: 24 }),
    fc.integer(),
  ])('a note item names the note at its position in its tuning', (tuning, string, fret, seed) => {
    const pos = { string, fret };
    const q = itemQuestion(
      formatItemId({ kind: 'note', tuning, pos }),
      TUNINGS.standard,
      createRng(seed),
    );
    if (!q || !isChoiceQuestion(q)) throw new Error('expected a choice question');
    expect(q.payload.board?.shown).toEqual([pos]);
    const named = q.payload.options[q.answer] as PitchClass;
    expect(chroma(named)).toBe(chroma(noteAt(TUNINGS[tuning], pos).pc));
  });
});
