import { fc, test } from '@fast-check/vitest';
import { expect } from 'vitest';
import { interval, intervalBetween, invert, transposeBy } from './intervals';
import type { PitchClass } from './types';

// Every simple interval whose inversion is also simple: numbers 1..8, the usual qualities.
// d1 (negative) and A8 (more than an octave) have no simple inversion, so they are left out.
const simpleInterval = fc
  .oneof(
    fc.tuple(fc.constantFrom('P', 'A', 'd', 'AA', 'dd'), fc.constantFrom(4, 5)),
    fc.tuple(fc.constantFrom('P', 'A'), fc.constant(1)),
    fc.tuple(fc.constantFrom('P', 'd'), fc.constant(8)),
    fc.tuple(fc.constantFrom('M', 'm', 'A', 'd'), fc.constantFrom(2, 3, 6, 7)),
  )
  .map(([q, num]) => interval(`${q}${num}`));

const pitchClass = fc
  .tuple(fc.constantFrom('C', 'D', 'E', 'F', 'G', 'A', 'B'), fc.constantFrom('', '#', 'b'))
  .map(([l, a]) => `${l}${a}` as PitchClass);

test.prop([simpleInterval])('inverting twice is the identity', (iv) => {
  expect(invert(invert(iv))).toEqual(iv);
});

test.prop([simpleInterval])('an interval and its inversion add up to 12 semitones', (iv) => {
  expect(iv.semitones + invert(iv).semitones).toBe(12);
});

test.prop([simpleInterval])('an interval and its inversion add up to 9 in number', (iv) => {
  expect(iv.number + invert(iv).number).toBe(9);
});

test.prop([
  pitchClass,
  fc.constantFrom('m2', 'M2', 'm3', 'M3', 'P4', 'P5', 'm6', 'M6', 'm7', 'M7'),
])('intervalBetween undoes transposeBy', (root, name) => {
  expect(intervalBetween(root, transposeBy(root, name)).name).toBe(name);
});
