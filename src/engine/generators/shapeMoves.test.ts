import { fc, test } from '@fast-check/vitest';
import { describe, expect, it } from 'vitest';
import {
  INTERVAL_NAMES,
  TUNINGS,
  TUNING_IDS,
  interval,
  midiAt,
  powerChordShape,
  type FretPos,
  type PitchClass,
} from '../../theory';
import { createRng } from '../rng';
import { generateQuestion, resolveParams } from './registry';
import type { TapQuestion } from './types';

// docs/PLAN.md C5: placeShape can start on a power chord, move it by an interval and ask for the
// new root (lesson 5.4, "up a 4th, down a whole step").

const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
const key = (p: FretPos) => `${p.string}:${p.fret}`;
const up = (name: string) => ({ interval: name, direction: 'up' });
const down = (name: string) => ({ interval: name, direction: 'down' });

function ask(params: Record<string, unknown>, tuning = TUNINGS.standard, seed = 1): TapQuestion {
  const q = generateQuestion('placeShape', params, tuning, createRng(seed), 1);
  if (q.type !== 'placeShape') throw new Error(q.type);
  return q;
}

describe('placeShape moves', () => {
  it('shows the chord to move and takes every spot of the new root at that pitch', () => {
    const q = ask({
      roots: ['E'],
      fromStrings: [6],
      rootStrings: [6, 5],
      frets: [0, 5],
      moves: [up('P4')],
    });
    expect(q.prompt).toBe(
      'This is E5. Move it up a perfect 4th: tap the new root on strings 6 and 5.',
    );
    expect(q.payload.mode).toBe('any');
    expect(q.payload.board.shown.map(key)).toEqual(['6:0', '5:2', '4:2']);
    expect(q.payload.board.shown.map((m) => m.degree)).toEqual(['1', '5', '1']);
    // The spot nearest the hand comes first: it is the one shown when the answer is wrong.
    expect(q.answer.map(key)).toEqual(['5:0', '6:5']);
    expect(q.payload.reveal.map((m) => m.name)).toEqual(['A', 'A']);
    expect(q.payload.shapes![0]!.map(key)).toEqual(['5:0', '4:2', '3:2']);
    expect(q.sound).toEqual({ notes: ['A2', 'E3', 'A3'], mode: 'chord' });
  });

  it('does not take the same letter an octave away: that is another move', () => {
    const q = ask({
      roots: ['E'],
      fromStrings: [6],
      rootStrings: [6, 5],
      frets: [0, 12],
      moves: [up('P4')],
    });
    expect(q.answer.map(key)).toEqual(['5:0', '6:5']);
  });

  it('moves down a whole step along the string', () => {
    const q = ask({ roots: ['G'], rootStrings: [6], frets: [0, 5], moves: [down('M2')] });
    expect(q.prompt).toBe('This is G5. Move it down a whole step: tap the new root on string 6.');
    expect(q.payload.board.shown.map(key)).toEqual(['6:3', '5:5', '4:5']);
    expect(q.answer.map(key)).toEqual(['6:1']);
    expect(q.payload.reveal[0]!.name).toBe('F');
  });

  it('spells the new chord by the interval: a 4th above F is Bb, not A#', () => {
    const q = ask({
      roots: ['F'],
      fromStrings: [6],
      rootStrings: [5],
      frets: [0, 5],
      moves: [up('P4')],
    });
    expect(q.answer.map(key)).toEqual(['5:1']);
    expect(q.payload.reveal[0]!.name).toBe('Bb');
  });

  it('keeps the one-finger shape in drop D', () => {
    const q = ask(
      { roots: ['G'], rootStrings: [6], frets: [0, 5], moves: [down('M2')] },
      TUNINGS.dropD,
    );
    expect(q.payload.board.shown.map(key)).toEqual(['6:5', '5:5', '4:5']);
    expect(q.answer.map(key)).toEqual(['6:3']);
  });

  it.each(TUNING_IDS)('in %s, shows a whole chord and takes the right pitch only', (id) => {
    const t = TUNINGS[id];
    const params = {
      roots: ['C', 'D', 'E', 'F', 'G', 'A', 'B'],
      rootStrings: [6, 5],
      frets: [0, 7],
      moves: [up('P4'), down('M2'), up('M2')],
    };
    const asked = new Set<string>();
    for (const seed of SEEDS) {
      const q = ask(params, t, seed);
      const [, root, direction, spoken] = /^This is (\S+)5\. Move it (up|down) (.+?):/.exec(
        q.prompt,
      )!;
      asked.add(`${direction} ${spoken}`);
      const semitones = interval(spoken === 'a perfect 4th' ? 'P4' : 'M2').semitones;
      const [start] = q.payload.board.shown;
      // The chord shown is the whole one theory builds, and it sits on the drawn board.
      expect(q.payload.board.shown.map(key)).toEqual(
        powerChordShape(root as PitchClass, start!.string, t, { minFret: start!.fret }).map(key),
      );
      for (const m of q.payload.board.shown) {
        expect(m.fret).toBeGreaterThanOrEqual(0);
        expect(m.fret).toBeLessThanOrEqual(7);
      }
      const target = midiAt(t, start!) + (direction === 'up' ? semitones : -semitones);
      const right: string[] = [];
      for (const string of [6, 5]) {
        for (let fret = 0; fret <= 7; fret++) {
          if (midiAt(t, { string, fret }) === target) right.push(`${string}:${fret}`);
        }
      }
      expect(q.answer.map(key).sort(), q.prompt).toEqual(right.sort());
      const away = q.answer.map((p) => Math.abs(p.fret - start!.fret));
      expect(away, q.prompt).toEqual([...away].sort((a, b) => a - b));
      // No E#, Fb or double accidentals for a chord a player has to find.
      for (const m of q.payload.reveal) expect(m.name).toMatch(/^([A-G]|[CDFGA]#|[DEGAB]b)$/);
    }
    expect([...asked].sort()).toEqual(['down a whole step', 'up a perfect 4th', 'up a whole step']);
  });

  it('gives two starting spots of one chord different ids', () => {
    const params = { roots: ['A'], rootStrings: [6, 5], frets: [0, 7], moves: [up('M2')] };
    const ids = new Map<string, string>();
    for (const seed of SEEDS) {
      const q = ask(params, TUNINGS.standard, seed);
      ids.set(key(q.payload.board.shown[0]!), q.id);
    }
    expect(ids.size).toBe(2);
    expect(new Set(ids.values()).size).toBe(2);
  });

  it('throws when no chord can make the move inside the frets', () => {
    expect(() =>
      ask({ roots: ['E'], rootStrings: [6], frets: [0, 5], moves: [down('M2')] }),
    ).toThrow(/No shape fits/);
  });

  // C# up a major 3rd is E#, D# up one is F##: neither is a name to look for on a neck.
  it.each(['C#', 'D#'])('does not ask a move from %s up a major 3rd', (root) => {
    expect(() =>
      ask({ roots: [root], rootStrings: [6, 5], frets: [0, 12], moves: [up('M3')] }),
    ).toThrow(/No shape fits/);
  });

  it('asks each move about as often, however many chords can make it', () => {
    // In frets 0 to 7 a dozen chords can go up a whole step, and only E5 up an octave.
    const params = {
      roots: ['C', 'D', 'E', 'F', 'G', 'A', 'B'],
      rootStrings: [6, 5],
      frets: [0, 7],
      moves: [up('M2'), up('P8')],
    };
    const seeds = Array.from({ length: 200 }, (_, i) => i + 1);
    const octaves = seeds.filter((s) => ask(params, TUNINGS.standard, s).id.includes(':upP8:'));
    expect(octaves.length / seeds.length).toBeGreaterThan(0.4);
    expect(octaves.length / seeds.length).toBeLessThan(0.6);
  });

  it('moves power chords only, by a named interval', () => {
    expect(() =>
      resolveParams('placeShape', { fromStrings: [6], moves: [up('P4')] }, 1),
    ).not.toThrow();
    expect(() => resolveParams('placeShape', { shape: 'octave', moves: [up('P4')] }, 1)).toThrow();
    expect(() => resolveParams('placeShape', { moves: [up('P9')] }, 1)).toThrow();
    expect(() => resolveParams('placeShape', { moves: [] }, 1)).toThrow();
    expect(() => resolveParams('placeShape', { fromStrings: [7], moves: [up('P4')] }, 1)).toThrow();
  });

  // A wrong move says nothing about knowing where the new chord is, so it isn't that SRS fact.
  it('keeps a move out of the "where is this chord" review item', () => {
    const moved = ask({ roots: ['G'], rootStrings: [6], frets: [0, 5], moves: [down('M2')] });
    expect(moved.srsItemId).toBeUndefined();
    const plain = ask({ roots: ['F'], rootStrings: [6], frets: [0, 5] });
    expect(plain.srsItemId).toBe('shape:standard:power:F');
  });

  it('leaves a plain question with an empty board', () => {
    const q = ask({ roots: ['A'], rootStrings: [6], frets: [0, 5] });
    expect(q.prompt).toBe('Tap the root of A5 on string 6.');
    expect(q.payload.board.shown).toEqual([]);
  });
});

const ROOTS: PitchClass[] = ['C', 'C#', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const someStrings = fc.subarray([1, 2, 3, 4, 5, 6], { minLength: 1 });

test.prop(
  [
    fc.constantFrom(...TUNING_IDS).map((id) => TUNINGS[id]),
    fc.subarray(ROOTS, { minLength: 1 }),
    fc.constantFrom(...INTERVAL_NAMES),
    fc.constantFrom('up', 'down'),
    someStrings,
    someStrings,
    fc
      .tuple(fc.integer({ min: 0, max: 24 }), fc.integer({ min: 0, max: 24 }))
      .map(([a, b]) => [Math.min(a, b), Math.max(a, b)] as const),
    fc.integer(),
  ],
  { numRuns: 300 },
)(
  'a move shows a whole chord and takes every spot of the new root at the moved pitch',
  (t, roots, name, direction, rootStrings, fromStrings, [low, high], seed) => {
    const params = {
      roots,
      rootStrings,
      fromStrings,
      frets: [low, high],
      moves: [{ interval: name, direction }],
    };
    let q: TapQuestion;
    try {
      q = ask(params, t, seed);
    } catch (e) {
      expect((e as Error).message).toMatch(/No shape fits/);
      return;
    }
    const [start] = q.payload.board.shown;
    expect(fromStrings).toContain(start!.string);
    expect(roots).toContain(start!.name);
    for (const m of q.payload.board.shown) {
      expect(m.fret >= low && m.fret <= high).toBe(true);
    }
    const pitch = midiAt(t, start!) + interval(name).semitones * (direction === 'up' ? 1 : -1);
    const root = q.payload.reveal[0]!.name!;
    // Every cell at that pitch whose chord is on the neck. Strings 1 and 2 have no room for one.
    const expected = rootStrings
      .filter((string) => string > 2)
      .flatMap((string) =>
        Array.from({ length: high - low + 1 }, (_, i) => ({ string, fret: low + i })),
      )
      .filter((p) => midiAt(t, p) === pitch)
      .filter((p) =>
        powerChordShape(root, p.string, t, { minFret: p.fret }).every((n) => n.fret <= 24),
      );
    expect(q.answer.map(key).sort()).toEqual(expected.map(key).sort());
    expect(q.payload.reveal[0]!.name).toMatch(/^([A-G]|[CDFGA]#|[DEGAB]b)$/);
  },
);
