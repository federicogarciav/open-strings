import { fc, test } from '@fast-check/vitest';
import { expect } from 'vitest';
import { chroma } from './notes';
import { TUNINGS, TUNING_IDS, midiAt, noteAt, octavePositions, positionsOf } from './tunings';
import type { AccidentalPref, PitchClass } from './types';

// The 17 everyday names from section 4.
const pitchClass = fc.constantFrom<PitchClass>(
  'C',
  'C#',
  'Db',
  'D',
  'D#',
  'Eb',
  'E',
  'F',
  'F#',
  'Gb',
  'G',
  'G#',
  'Ab',
  'A',
  'A#',
  'Bb',
  'B',
);
const tuning = fc.constantFrom(...TUNING_IDS).map((id) => TUNINGS[id]);
const range = fc
  .tuple(fc.integer({ min: 0, max: 24 }), fc.integer({ min: 0, max: 24 }))
  .map(([a, b]) => [Math.min(a, b), Math.max(a, b)] as const);

const accidentalsFor = (pc: PitchClass): AccidentalPref =>
  pc.includes('#') ? 'sharps' : pc.includes('b') ? 'flats' : 'auto';

test.prop([pitchClass, tuning, range])(
  'noteAt(t, p).pc equals the searched pc for every result, every tuning',
  (pc, t, r) => {
    for (const p of positionsOf(pc, t, r)) {
      expect(noteAt(t, p, { accidentals: accidentalsFor(pc) }).pc).toBe(pc);
    }
  },
);

test.prop([pitchClass, tuning, range])(
  'positionsOf finds every fret in range with that pitch class',
  (pc, t, r) => {
    const found = new Set(positionsOf(pc, t, r).map((p) => `${p.string}:${p.fret}`));
    for (let string = 1; string <= 6; string++) {
      for (let fret = r[0]; fret <= r[1]; fret++) {
        const match = midiAt(t, { string, fret }) % 12 === chroma(pc);
        expect(found.has(`${string}:${fret}`)).toBe(match);
      }
    }
  },
);

test.prop([tuning, fc.integer({ min: 1, max: 6 }), fc.integer({ min: 0, max: 12 }), range])(
  'octave positions share the pitch class and sit whole octaves away',
  (t, string, fret, r) => {
    const from = { string, fret };
    const result = octavePositions(t, from, r);
    for (const { pos, octaves } of result) {
      expect(Number.isInteger(octaves)).toBe(true);
      expect(midiAt(t, pos) - midiAt(t, from)).toBe(12 * octaves);
      expect(pos).not.toEqual(from);
    }
    // Complete: every other in-range fret with the same pitch class appears exactly once.
    const listed = result.map((o) => `${o.pos.string}:${o.pos.fret}`);
    expect(new Set(listed).size).toBe(listed.length);
    for (let s = 1; s <= 6; s++) {
      for (let f = r[0]; f <= r[1]; f++) {
        const same = (midiAt(t, { string: s, fret: f }) - midiAt(t, from)) % 12 === 0;
        const isFrom = s === string && f === fret;
        expect(listed.includes(`${s}:${f}`)).toBe(same && !isFrom);
      }
    }
  },
);
