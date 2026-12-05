import { describe, expect, it } from 'vitest';
import { createRng, type Rng } from './rng';

const take = (rng: Rng, n: number) => Array.from({ length: n }, () => rng());

describe('createRng', () => {
  it('gives the same sequence for the same seed', () => {
    expect(take(createRng(42), 20)).toEqual(take(createRng(42), 20));
  });

  it('gives a different sequence for a different seed', () => {
    expect(take(createRng(1), 5)).not.toEqual(take(createRng(2), 5));
  });

  // Reference values from the standard mulberry32 algorithm. Seeded tests all over the app depend
  // on these sequences staying put.
  it.each([
    [42, [0.6011037519201636, 0.44829055899754167, 0.8524657934904099, 0.6697340414393693]],
    [0, [0.26642920868471265, 0.0003297457005828619, 0.2232720274478197, 0.1462021479383111]],
    [-1, [0.8964226141106337, 0.189478256739676, 0.7156526781618595, 0.9440599093213677]],
  ])('keeps the pinned sequence for seed %i', (seed, expected) => {
    expect(take(createRng(seed), 4)).toEqual(expected);
  });

  it('keeps independent state per generator', () => {
    const a = createRng(7);
    const b = createRng(7);
    take(a, 3);
    expect(take(b, 3)).toEqual(take(createRng(7), 3));
  });
});
