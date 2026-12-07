import { fc, test } from '@fast-check/vitest';
import { expect } from 'vitest';
import { chroma, midi } from './notes';
import { scaleNotes } from './scales';
import { chordNotes } from './chords';
import {
  CHORD_SHAPE_QUALITIES,
  chordShape,
  octaveShape,
  pentatonicBox,
  pentatonicBoxes,
  powerChordShape,
  scaleShape,
  threeNotesPerString,
  type ShapeNote,
} from './shapes';
import { TUNINGS, TUNING_IDS, midiAt, positionsOf } from './tunings';
import type { PitchClass, ScaleId, Tuning } from './types';

const root = fc.constantFrom<PitchClass>(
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
const pent = fc.constantFrom<'minorPent' | 'majorPent'>('minorPent', 'majorPent');
const sevenNote = fc.constantFrom<ScaleId>(
  'major',
  'naturalMinor',
  'harmonicMinor',
  'dorian',
  'phrygian',
  'lydian',
  'mixolydian',
  'locrian',
);
const minFret = fc.integer({ min: 0, max: 12 });

const expectInScale = (shape: ShapeNote[], r: PitchClass, id: ScaleId) => {
  const scale = scaleNotes(r, id);
  for (const n of shape) {
    expect(scale).toContain(n.note.pc);
    expect(n.fret).toBeGreaterThanOrEqual(0);
  }
};

const expectSounds = (shape: ShapeNote[], tun: Tuning) => {
  for (const n of shape) expect(midi(n.note)).toBe(midiAt(tun, n));
};

test.prop([root, pent, fc.integer({ min: 1, max: 5 }), tuning, minFret])(
  'every pentatonic box note belongs to the scale',
  (r, id, box, tun, from) => {
    const shape = pentatonicBox(r, id, box, tun, from);
    expect(shape).toHaveLength(12);
    expectInScale(shape, r, id);
    expectSounds(shape, tun);
    expect(Math.min(...shape.map((n) => n.fret))).toBeGreaterThanOrEqual(from);
  },
);

test.prop([root, sevenNote, fc.integer({ min: 1, max: 7 }), tuning, minFret])(
  'every 3-notes-per-string note belongs to the scale',
  (r, id, degree, tun, from) => {
    const shape = threeNotesPerString(r, id, degree, tun, from);
    expect(shape).toHaveLength(18);
    expectInScale(shape, r, id);
    expectSounds(shape, tun);
  },
);

test.prop([
  root,
  fc.constantFrom<ScaleId>('major', 'naturalMinor'),
  fc.constantFrom<5 | 6>(5, 6),
  tuning,
  minFret,
])(
  'every scale shape note belongs to the scale and the root is on the root string',
  (r, id, rootString, tun, from) => {
    const shape = scaleShape(r, id, rootString, tun, from);
    expectInScale(shape, r, id);
    expectSounds(shape, tun);
    expect(shape.some((n) => n.string === rootString && n.label === '1')).toBe(true);
    const fretsUsed = shape.map((n) => n.fret);
    expect(Math.max(...fretsUsed) - Math.min(...fretsUsed)).toBeLessThanOrEqual(4);
  },
);

test.prop([root, pent, tuning])(
  'the 5 boxes together cover every scale note in frets 0 to 15',
  (r, id, tun) => {
    const boxes = pentatonicBoxes(r, id, tun, [0, 15]);
    const covered = new Set(boxes.flatMap((b) => b.positions.map((n) => `${n.string}:${n.fret}`)));
    for (const pc of scaleNotes(r, id)) {
      for (const p of positionsOf(pc, tun, [0, 15])) {
        expect(covered.has(`${p.string}:${p.fret}`)).toBe(true);
      }
    }
    for (const b of boxes) expectInScale(b.positions, r, id);
  },
);

test.prop([root, fc.constantFrom(4, 5, 6), tuning, minFret])(
  'power chords are root, fifth and octave in any tuning',
  (r, rootString, tun, from) => {
    const [rootNote, fifth, octave] = powerChordShape(r, rootString, tun, { minFret: from });
    expect(rootNote && fifth && octave).toBeTruthy();
    if (!rootNote || !fifth || !octave) return;
    expect(chroma(rootNote.note.pc)).toBe(chroma(r));
    expect(midiAt(tun, fifth) - midiAt(tun, rootNote)).toBe(7);
    expect(midiAt(tun, octave) - midiAt(tun, rootNote)).toBe(12);
    expect(rootNote.fret).toBeGreaterThanOrEqual(from);
    expectSounds([rootNote, fifth, octave], tun);
  },
);

test.prop([root, fc.constantFrom(3, 4, 5, 6), tuning, minFret])(
  'octave shapes are 12 semitones apart, two strings up',
  (r, rootString, tun, from) => {
    const [low, high] = octaveShape(r, rootString, tun, from);
    if (!low || !high) throw new Error('octave shape needs two notes');
    expect(high.string).toBe(rootString - 2);
    expect(midiAt(tun, high) - midiAt(tun, low)).toBe(12);
    expect(high.note.pc).toBe(low.note.pc);
  },
);

test.prop([
  root,
  fc.constantFrom<5 | 6>(5, 6),
  fc.constantFrom(...TUNING_IDS),
  fc.integer({ min: 0, max: 12 }),
  fc.nat(),
])(
  'chord shapes: the chord tones as the chord spells them, all of them, with the root lowest',
  (r, rootString, tuningId, minFret, pickQuality) => {
    const qualities = CHORD_SHAPE_QUALITIES[rootString];
    const quality = qualities[pickQuality % qualities.length]!;
    const t = TUNINGS[tuningId];
    const shape = chordShape(r, quality, rootString, t, minFret);
    const tones = chordNotes(r, quality);
    expect(shape[0]).toMatchObject({ string: rootString, label: '1' });
    expect(shape[0]!.fret).toBeGreaterThanOrEqual(minFret);
    expect(shape[0]!.note.pc).toBe(r);
    for (const n of shape) {
      expect(tones).toContain(n.note.pc);
      expect(midi(n.note)).toBe(midiAt(t, n));
      expect(midi(n.note)).toBeGreaterThanOrEqual(midi(shape[0]!.note));
      expect(n.fret).toBeGreaterThanOrEqual(0);
      expect(n.string).toBeLessThanOrEqual(rootString);
    }
    // Nothing is left out: every chord tone sounds somewhere in the shape.
    expect(new Set(shape.map((n) => n.note.pc))).toEqual(new Set(tones));
  },
);
