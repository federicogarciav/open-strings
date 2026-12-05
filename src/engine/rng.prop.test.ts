import { fc, test } from '@fast-check/vitest';
import { expect } from 'vitest';
import { createRng } from './rng';

const take = (seed: number, n: number) => {
  const rng = createRng(seed);
  return Array.from({ length: n }, () => rng());
};

test.prop([fc.integer(), fc.integer({ min: 1, max: 200 })])(
  'same seed gives the same sequence',
  (seed, n) => {
    expect(take(seed, n)).toEqual(take(seed, n));
  },
);

test.prop([fc.integer()])('every value is in [0, 1)', (seed) => {
  for (const value of take(seed, 100)) {
    expect(value).toBeGreaterThanOrEqual(0);
    expect(value).toBeLessThan(1);
  }
});
