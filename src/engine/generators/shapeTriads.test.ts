import { describe, expect, it } from 'vitest';
import {
  TUNINGS,
  TUNING_IDS,
  chordNotes,
  chroma,
  noteAt,
  type FretPos,
  type PitchClass,
} from '../../theory';
import { createRng } from '../rng';
import { generateQuestion, resolveParams } from './registry';
import type { TapQuestion } from './types';

// docs/PLAN.md C8: placeShape can ask for a triad on the top three strings (lesson 8.7): tap the
// root on string 3 and the chord is drawn above it.

const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
const key = (p: FretPos) => `${p.string}:${p.fret}`;

function ask(params: Record<string, unknown>, tuning = TUNINGS.standard, seed = 1): TapQuestion {
  const q = generateQuestion('placeShape', params, tuning, createRng(seed), 1);
  if (q.type !== 'placeShape') throw new Error(q.type);
  return q;
}

const triad = (extra: Record<string, unknown> = {}) => ({
  shape: 'triad',
  roots: ['D'],
  qualities: ['maj'],
  rootStrings: [3],
  frets: [0, 9],
  ...extra,
});

describe('placeShape triads', () => {
  it('asks for the root of a major triad on string 3 and draws the chord above it', () => {
    const q = ask(triad());
    expect(q.prompt).toBe('Tap the root of D major on string 3.');
    expect(q.payload.mode).toBe('any');
    expect(q.payload.board.shown).toEqual([]);
    expect(q.answer.map(key)).toEqual(['3:7']);
    expect(q.payload.reveal.map((m) => [m.name, m.degree])).toEqual([['D', '1']]);
    expect(q.payload.shapes![0]!.map(key)).toEqual(['3:7', '2:7', '1:5']);
    expect(q.payload.shapes![0]!.map((m) => m.degree)).toEqual(['1', '3', '5']);
    expect(q.sound).toEqual({ notes: ['D4', 'F#4', 'A4'], mode: 'chord' });
  });

  it('asks for a minor triad with its flat 3rd', () => {
    const q = ask(triad({ qualities: ['min'] }));
    expect(q.prompt).toBe('Tap the root of D minor on string 3.');
    expect(q.payload.shapes![0]!.map(key)).toEqual(['3:7', '2:6', '1:5']);
    expect(q.payload.shapes![0]!.map((m) => m.degree)).toEqual(['1', 'b3', '5']);
  });

  it('asks both qualities when none is named, about as often as each other', () => {
    const asked = SEEDS.map((seed) => ask(triad({ qualities: undefined }), TUNINGS.standard, seed));
    const minors = asked.filter((q) => q.prompt.includes('minor')).length;
    expect(minors).toBeGreaterThan(10);
    expect(minors).toBeLessThan(30);
  });

  it('skips a root whose shape would fall below the nut, and takes the same root an octave up', () => {
    // G major at the nut needs the 5th at fret -2, so only the shape at fret 12 counts.
    const q = ask(triad({ roots: ['G'], frets: [0, 12] }));
    expect(q.answer.map(key)).toEqual(['3:12']);
    expect(() => ask(triad({ roots: ['G'] }))).toThrow('No shape fits these frets');
  });

  it('only takes the root on string 3', () => {
    // D is also on string 6 at fret 10, but the shape stands on strings 3, 2 and 1.
    const q = ask(triad({ rootStrings: [6, 3], frets: [0, 12] }));
    expect(q.answer.map(key)).toEqual(['3:7']);
    expect(q.prompt).toBe('Tap the root of D major on strings 6 and 3.');
  });

  it('names the shape for the tuning the player is in', () => {
    const q = ask(triad(), TUNINGS.facgce);
    expect(q.payload.shapes![0]!.map(key)).toEqual(['3:7', '2:6', '1:5']);
  });

  it('is its own fact for each root and quality', () => {
    const ids = new Set(
      (['D', 'E', 'A'] as const).flatMap((root) =>
        (['maj', 'min'] as const).map(
          (quality) => ask(triad({ roots: [root], qualities: [quality], frets: [0, 12] })).id,
        ),
      ),
    );
    expect(ids.size).toBe(6);
  });

  it('creates no review item: no item id names a triad yet', () => {
    expect(ask(triad()).srsItemId).toBeUndefined();
  });

  it('only takes qualities with the triad shape, and never moves', () => {
    expect(() =>
      resolveParams(
        'placeShape',
        { shape: 'power', roots: ['D'], rootStrings: [6], frets: [0, 5], qualities: ['maj'] },
        1,
      ),
    ).toThrow();
    expect(() =>
      resolveParams('placeShape', triad({ moves: [{ interval: 'P4', direction: 'up' }] }), 1),
    ).toThrow();
    expect(() => resolveParams('placeShape', triad({ qualities: ['dim'] }), 1)).toThrow();
  });

  it('is the chord it names at every root the answer lists, in every tuning', () => {
    const roots: PitchClass[] = ['C', 'D', 'E', 'F', 'A', 'Bb', 'F#', 'Eb'];
    for (const id of TUNING_IDS) {
      const t = TUNINGS[id];
      for (const seed of SEEDS) {
        const q = ask(triad({ roots, qualities: ['maj', 'min'], frets: [0, 20] }), t, seed);
        const name = `${id} seed ${seed}: ${q.prompt}`;
        const [, root, quality] = /root of (\S+) (major|minor)/.exec(q.prompt)!;
        for (const spot of q.answer) {
          expect(chroma(noteAt(t, spot).pc), name).toBe(chroma(root as PitchClass));
        }
        for (const shape of q.payload.shapes!) {
          expect(
            shape.map((m) => m.name),
            name,
          ).toEqual(chordNotes(root as PitchClass, quality === 'major' ? 'maj' : 'min'));
        }
      }
    }
  });
});
