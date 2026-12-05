import { fc, test } from '@fast-check/vitest';
import { expect } from 'vitest';
import { areEnharmonic, midi, noteFromMidi, parseNote, transpose } from './notes';
import type { Note } from './types';

const accidentals = fc.constantFrom('sharps' as const, 'flats' as const);
const midiNumber = fc.integer({ min: 12, max: 115 });

// Any spelled note: letter, up to two sharps or flats, octave 0..8.
const anyNote: fc.Arbitrary<Note> = fc
  .tuple(
    fc.constantFrom('C', 'D', 'E', 'F', 'G', 'A', 'B'),
    fc.constantFrom('', '#', 'b', '##', 'bb'),
    fc.integer({ min: 0, max: 8 }),
  )
  .map(([letter, acc, octave]) => parseNote(`${letter}${acc}${octave}`));

test.prop([midiNumber, accidentals, fc.integer({ min: -12, max: 12 })])(
  'transpose(n) then transpose(-n) returns the original note',
  (m, acc, semis) => {
    const note = noteFromMidi(m, acc);
    expect(transpose(transpose(note, semis, acc), -semis, acc)).toEqual(note);
  },
);

// Any spelling: the round trip lands on the same pitch, though E#3 may come back as F3.
test.prop([anyNote, accidentals, fc.integer({ min: -12, max: 12 })])(
  'transpose(n) then transpose(-n) returns the same pitch for any spelling',
  (note, acc, semis) => {
    expect(areEnharmonic(transpose(transpose(note, semis, acc), -semis, acc), note)).toBe(true);
  },
);

test.prop([anyNote, fc.integer({ min: -12, max: 12 }), accidentals])(
  'transpose moves the pitch by exactly n semitones',
  (note, semis, acc) => {
    expect(midi(transpose(note, semis, acc))).toBe(midi(note) + semis);
  },
);

test.prop([anyNote, fc.integer({ min: -2, max: 2 }), accidentals])(
  'transpose by whole octaves keeps the pitch class',
  (note, octaves, acc) => {
    const moved = transpose(note, 12 * octaves, acc);
    expect(moved.pc).toBe(note.pc);
    expect(moved.octave).toBe(note.octave + octaves);
  },
);

test.prop([midiNumber, accidentals])('noteFromMidi then midi is the identity', (m, acc) => {
  expect(midi(noteFromMidi(m, acc))).toBe(m);
});
