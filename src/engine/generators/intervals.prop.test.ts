import { fc, test } from '@fast-check/vitest';
import { expect } from 'vitest';
import {
  INTERVAL_NAMES,
  SCALE_IDS,
  TUNINGS,
  TUNING_IDS,
  chroma,
  degreeOf,
  interval,
  intervalLongName,
  midiAt,
  noteAt,
  scaleDegreeLabels,
  scaleNotes,
  type FretPos,
  type PitchClass,
  type Tuning,
} from '../../theory';
import { createRng } from '../rng';
import { generateQuestion } from './registry';
import type { Difficulty, Question } from './types';

const tuning = fc.constantFrom(...TUNING_IDS).map((id) => TUNINGS[id]);
const seed = fc.integer();
const difficulty = fc.constantFrom<Difficulty>(1, 2, 3, 4, 5);
const frets = fc
  .tuple(fc.integer({ min: 0, max: 24 }), fc.integer({ min: 0, max: 24 }))
  .map(([a, b]) => [Math.min(a, b), Math.max(a, b)] as [number, number]);
const intervalParams = fc.record({
  intervals: fc.subarray([...INTERVAL_NAMES], { minLength: 1 }),
  strings: fc.subarray([1, 2, 3, 4, 5, 6], { minLength: 1 }),
  frets,
  crossing: fc.constantFrom('avoid', 'only', 'any'),
});
const LONG_TO_NAME = new Map(INTERVAL_NAMES.map((n) => [intervalLongName(n), n]));
const crosses = (root: FretPos, target: FretPos) => root.string >= 3 && target.string <= 2;

/** The B string shift that `crossing` is about: strings 3 to 2 a major 3rd apart (not FACGCE). */
const shifts = (t: Tuning) =>
  midiAt(t, { string: 2, fret: 0 }) - midiAt(t, { string: 3, fret: 0 }) === 4;

/** Generates, or returns null when the generator refused (checked to be for a reason it names). */
function tryGenerate(...args: Parameters<typeof generateQuestion>): Question | null {
  try {
    return generateQuestion(...args);
  } catch (e) {
    expect(String(e)).toMatch(/No (interval|scale|shape)|fits/);
    return null;
  }
}

test.prop([tuning, intervalParams, seed, difficulty])(
  'buildInterval: every answer is the interval above the root, inside the window, crossing as asked',
  (t, ps, s, d) => {
    const q = tryGenerate('buildInterval', ps, t, createRng(s), d);
    if (!q || q.type !== 'buildInterval') return;
    const root = q.payload.board.shown[0]!;
    const asked = q.srsItemId!.replace('interval:', '');
    expect(ps.intervals).toContain(asked);
    expect(q.answer.length).toBeGreaterThan(0);
    for (const p of [root, ...q.answer]) {
      expect(ps.strings).toContain(p.string);
      expect(p.fret).toBeGreaterThanOrEqual(ps.frets[0]);
      expect(p.fret).toBeLessThanOrEqual(ps.frets[1]);
    }
    const pitch = midiAt(t, root) + interval(asked).semitones;
    for (const target of q.answer) expect(midiAt(t, target)).toBe(pitch);
    // No drawn cell with the right pitch is left out of the answer.
    for (const string of ps.strings) {
      for (let fret = ps.frets[0]; fret <= ps.frets[1]; fret++) {
        if (midiAt(t, { string, fret }) === pitch) {
          expect(q.answer).toContainEqual({ string, fret });
        }
      }
    }
    // The root was picked for a nearby shape that crosses (or not) as asked.
    const near = q.answer.filter((p) => root.string - p.string >= 0 && root.string - p.string <= 2);
    const crossing = shifts(t) ? ps.crossing : 'any';
    if (crossing === 'avoid') expect(near.some((p) => !crosses(root, p))).toBe(true);
    if (crossing === 'only') expect(near.some((p) => crosses(root, p))).toBe(true);
    // Root and target names never need a double sharp or flat.
    expect(q.prompt).not.toMatch(/##|bb/);
    for (const m of q.payload.reveal) expect(m.name).not.toMatch(/##|bb/);
  },
);

test.prop([tuning, intervalParams, seed, difficulty])(
  'nameInterval: the right option is the distance between the dots, and no two options sound alike',
  (t, ps, s, d) => {
    const q = tryGenerate('nameInterval', ps, t, createRng(s), d);
    if (!q || q.type !== 'nameInterval') return;
    const [root, target] = q.payload.board!.shown;
    const right = LONG_TO_NAME.get(q.payload.options[q.answer]!)!;
    expect(ps.intervals).toContain(right);
    expect(midiAt(t, target!) - midiAt(t, root!)).toBe(interval(right).semitones);
    const crossing = shifts(t) ? ps.crossing : 'any';
    if (crossing === 'avoid') expect(crosses(root!, target!)).toBe(false);
    if (crossing === 'only') expect(crosses(root!, target!)).toBe(true);
    const semis = q.payload.options.map((o) => interval(LONG_TO_NAME.get(o)!).semitones);
    expect(new Set(semis).size).toBe(semis.length);
  },
);

const stringsUp = fc.subarray([0, 1, 2], { minLength: 1 });

test.prop([tuning, intervalParams, stringsUp, seed, difficulty])(
  'stringsUp: both interval generators only ask where a shape that many strings up fits',
  (t, ps, up, s, d) => {
    const params = { ...ps, stringsUp: up };
    const built = tryGenerate('buildInterval', params, t, createRng(s), d);
    if (built?.type === 'buildInterval') {
      const root = built.payload.board.shown[0]!;
      expect(built.answer.some((p) => up.includes(root.string - p.string))).toBe(true);
    }
    const named = tryGenerate('nameInterval', params, t, createRng(s), d);
    if (named?.type === 'nameInterval') {
      const [root, target] = named.payload.board!.shown;
      expect(up).toContain(root!.string - target!.string);
      expect(named.prompt).not.toMatch(/##|bb/);
      expect(named.sound!.notes.join(' ')).not.toMatch(/##|bb/);
    }
  },
);

const scaleParams = fc.record({
  scales: fc.subarray([...SCALE_IDS], { minLength: 1 }),
  roots: fc.subarray(['C', 'D', 'E', 'F', 'G', 'A', 'B', 'Bb', 'Eb', 'F#'] as PitchClass[], {
    minLength: 1,
  }),
});

test.prop([tuning, scaleParams, frets, fc.constantFrom('pattern', 'string'), seed, difficulty])(
  'completeScale: every shown and missing note is in the scale, inside the frets asked',
  (t, ps, fr, shape, s, d) => {
    const q = tryGenerate('completeScale', { ...ps, frets: fr, shape }, t, createRng(s), d);
    if (!q || q.type !== 'completeScale') return;
    const m = /^([A-G](?:#|b)?) /.exec(q.prompt)!;
    const r = m[1] as PitchClass;
    expect(ps.roots).toContain(r);
    const scale = ps.scales.find((id) => q.id.includes(`:${r}:${id}:`))!;
    expect(scale).toBeDefined();
    expect(q.answer.length).toBeGreaterThan(0);
    for (const p of [...q.payload.board.shown, ...q.answer]) {
      expect(degreeOf(noteAt(t, p), r, scale)).not.toBeNull();
      expect(p.fret).toBeGreaterThanOrEqual(fr[0]);
      expect(p.fret).toBeLessThanOrEqual(fr[1]);
    }
  },
);

test.prop([scaleParams, seed, difficulty])(
  'spellScale: the answer is always the scale as theory spells it, and every note is a chip',
  (ps, s, d) => {
    const q = tryGenerate('spellScale', ps, TUNINGS.standard, createRng(s), d);
    if (!q || q.type !== 'spellScale') return;
    const ok = ps.roots.some((r) =>
      ps.scales.some((id) => JSON.stringify(scaleNotes(r, id)) === JSON.stringify(q.answer)),
    );
    expect(ok).toBe(true);
    for (const pc of q.answer) expect(q.payload.chips).toContain(pc);
    // A distractor never duplicates a right chip.
    expect(new Set(q.payload.chips).size).toBe(q.payload.chips.length);
  },
);

test.prop([scaleParams, seed, difficulty])(
  "scaleDegree: the right option matches theory's degree for that note",
  (ps, s, d) => {
    const q = tryGenerate('scaleDegree', ps, TUNINGS.standard, createRng(s), d);
    if (!q || q.type !== 'multipleChoice') return;
    const [, tonic, id, deg] = q.srsItemId!.split(':') as [string, PitchClass, string, string];
    const scale = SCALE_IDS.find((x) => x === id)!;
    expect(ps.scales).toContain(scale);
    expect(ps.roots).toContain(tonic);
    const labels = scaleDegreeLabels(scale);
    const notes = scaleNotes(tonic, scale);
    const i = labels.indexOf(deg);
    expect(i).toBeGreaterThanOrEqual(0);
    // Asked for the note, the answer is the note; asked for the degree, it is the label.
    expect([notes[i], deg]).toContain(q.payload.options[q.answer]);
    const sound = (o: string) => (labels.includes(o) ? o : chroma(o as PitchClass));
    expect(new Set(q.payload.options.map(sound)).size).toBe(q.payload.options.length);
  },
);
