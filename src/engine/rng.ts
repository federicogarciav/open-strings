/** Returns the next number in [0, 1). */
export type Rng = () => number;

/** Seeded generator (mulberry32). The app's only source of randomness: same seed, same sequence. */
export function createRng(seed: number): Rng {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
