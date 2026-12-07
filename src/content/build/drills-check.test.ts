import { describe, expect, it } from 'vitest';
import { drillsCheckPlugin } from '../../../scripts/vite-drills';
import { DRILLS } from '../../engine/drills/config';

// docs/PLAN.md F11.1: the drill config is validated by zod at build. The plugin's buildStart runs
// on `vite build` and when the dev server starts; a bad config stops both with every problem.

type BuildStart = (this: { error: (message: string) => never }) => Promise<void>;
const context = {
  error(message: string): never {
    throw new Error(message);
  },
};
const run = (config?: unknown) =>
  (drillsCheckPlugin(config) as unknown as { buildStart: BuildStart }).buildStart.call(context);

describe('drills check at build', () => {
  it('lets the real config through, read from its file', async () => {
    await expect(run()).resolves.toBeUndefined();
    await expect(run(DRILLS)).resolves.toBeUndefined();
  });

  it('stops the build on a bad config, naming the problem', async () => {
    const bad = structuredClone(DRILLS) as unknown as { levels: { unlockedBy: string }[] }[];
    bad[0]!.levels[0]!.unlockedBy = 'soon';
    await expect(run(bad)).rejects.toThrow(/drills.*0\.levels\.0\.unlockedBy/s);
  });
});
