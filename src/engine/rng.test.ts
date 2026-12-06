import { describe, expect, it } from 'vitest';
import { createRng, int, pick, sample, shuffle, type Rng } from './rng';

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

describe('rng helpers', () => {
  it('int stays inside the inclusive bounds and hits both ends', () => {
    const rng = createRng(3);
    const seen = new Set(Array.from({ length: 400 }, () => int(rng, 2, 5)));
    expect([...seen].sort()).toEqual([2, 3, 4, 5]);
  });

  it('int with equal bounds returns that number', () => {
    expect(int(createRng(1), 7, 7)).toBe(7);
  });

  it('int refuses an empty or fractional range', () => {
    expect(() => int(createRng(1), 5, 4)).toThrow(RangeError);
    expect(() => int(createRng(1), 0.5, 4)).toThrow(RangeError);
  });

  it('int maps the low and high end of the rng to the bounds', () => {
    expect(int(() => 0, 1, 6)).toBe(1);
    expect(int(() => 0.9999999, 1, 6)).toBe(6);
  });

  it('pick returns an item and covers all of them', () => {
    const rng = createRng(9);
    const seen = new Set(Array.from({ length: 200 }, () => pick(rng, ['a', 'b', 'c'])));
    expect([...seen].sort()).toEqual(['a', 'b', 'c']);
  });

  it('pick refuses an empty list', () => {
    expect(() => pick(createRng(1), [])).toThrow(/empty/);
  });

  it('shuffle keeps every item once and leaves the input alone', () => {
    const input = [1, 2, 3, 4, 5, 6, 7, 8];
    const out = shuffle(createRng(5), input);
    expect(input).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect([...out].sort((a, b) => a - b)).toEqual(input);
    expect(out).not.toEqual(input);
  });

  it('shuffle is deterministic per seed', () => {
    expect(shuffle(createRng(11), [1, 2, 3, 4, 5])).toEqual(
      shuffle(createRng(11), [1, 2, 3, 4, 5]),
    );
  });

  it('shuffle can put the first item last (Fisher-Yates reaches every slot)', () => {
    const lastSeen = new Set<number>();
    const rng = createRng(2);
    for (let i = 0; i < 200; i++) lastSeen.add(shuffle(rng, [1, 2, 3]).at(-1)!);
    expect([...lastSeen].sort()).toEqual([1, 2, 3]);
  });

  it('sample returns n distinct items', () => {
    const out = sample(createRng(4), ['a', 'b', 'c', 'd', 'e'], 3);
    expect(out).toHaveLength(3);
    expect(new Set(out).size).toBe(3);
  });

  it('sample refuses more items than there are', () => {
    expect(() => sample(createRng(4), ['a'], 2)).toThrow(RangeError);
  });
});
