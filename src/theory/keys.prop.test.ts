import { fc, test } from '@fast-check/vitest';
import { expect } from 'vitest';
import { chordNotes } from './chords';
import {
  MAJOR_KEY_TONICS,
  MINOR_KEY_TONICS,
  diatonicSevenths,
  diatonicTriads,
  keyScale,
} from './keys';
import type { Key } from './types';

const key: fc.Arbitrary<Key> = fc.oneof(
  fc.constantFrom(...MAJOR_KEY_TONICS).map((tonic): Key => ({ tonic, mode: 'major' })),
  fc.constantFrom(...MINOR_KEY_TONICS).map((tonic): Key => ({ tonic, mode: 'minor' })),
);

test.prop([key])("every diatonic triad's notes are in the key's scale", (k) => {
  const scale = keyScale(k);
  for (const chord of diatonicTriads(k)) {
    // Rebuild the chord from its root and quality, so this checks the quality, not the stacking.
    const rebuilt = chordNotes(chord.root, chord.quality);
    expect(rebuilt).toEqual(chord.notes);
    for (const note of rebuilt) expect(scale).toContain(note);
  }
});

test.prop([key])("every diatonic 7th chord's notes are in the key's scale", (k) => {
  const scale = keyScale(k);
  for (const chord of diatonicSevenths(k)) {
    const rebuilt = chordNotes(chord.root, chord.quality);
    expect(rebuilt).toHaveLength(4);
    for (const note of rebuilt) expect(scale).toContain(note);
  }
});

test.prop([key])('chord roots walk the scale in order', (k) => {
  expect(diatonicTriads(k).map((c) => c.root)).toEqual(keyScale(k));
});
