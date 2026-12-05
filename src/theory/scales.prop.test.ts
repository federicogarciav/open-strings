import { fc, test } from '@fast-check/vitest';
import { expect } from 'vitest';
import { letterOf } from './notes';
import { scaleNotes } from './scales';
import type { PitchClass, ScaleId } from './types';

const root = fc
  .tuple(fc.constantFrom('C', 'D', 'E', 'F', 'G', 'A', 'B'), fc.constantFrom('', '#', 'b'))
  .map(([l, a]) => `${l}${a}` as PitchClass);

const sevenNoteScales: ScaleId[] = [
  'major',
  'naturalMinor',
  'harmonicMinor',
  'dorian',
  'phrygian',
  'lydian',
  'mixolydian',
  'locrian',
];

test.prop([root, fc.constantFrom(...sevenNoteScales)])(
  '7-note scales have 7 distinct letters',
  (r, id) => {
    const notes = scaleNotes(r, id);
    expect(notes).toHaveLength(7);
    expect(new Set(notes.map(letterOf)).size).toBe(7);
  },
);

test.prop([root, fc.constantFrom<ScaleId>('major', 'naturalMinor')])(
  'major and minor never mix sharps and flats',
  (r, id) => {
    const notes = scaleNotes(r, id);
    const hasSharp = notes.some((n) => n.includes('#'));
    const hasFlat = notes.some((n) => n.includes('b'));
    expect(hasSharp && hasFlat).toBe(false);
  },
);

test.prop([root, fc.constantFrom<ScaleId>('minorPent', 'majorPent')])(
  'pentatonics have 5 distinct notes',
  (r, id) => {
    expect(new Set(scaleNotes(r, id)).size).toBe(5);
  },
);
