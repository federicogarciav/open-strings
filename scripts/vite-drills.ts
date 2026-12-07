// The practice drill check at build (docs/PLAN.md F11.1). It loads the drill config and its zod
// schema when the build starts instead of importing them: anything the Vite config imports makes
// Vitest, and so Stryker, count every test as related to it (see src/repo-config.test.ts).
import { resolve } from 'node:path';
import { runnerImport, type Plugin } from 'vite';

const CONFIG = 'src/engine/drills/config.ts';
const SCHEMA = 'src/engine/drills/schema.ts';

async function load<T>(file: string): Promise<T> {
  const { module } = await runnerImport<T>(resolve(file), { configFile: false, logLevel: 'error' });
  return module;
}

/**
 * Checks the practice drill config with zod when a build or the dev server starts, so a bad level
 * stops `vite build` with every problem listed. Tests pass a config of their own.
 */
export function drillsCheckPlugin(config?: unknown): Plugin {
  return {
    name: 'open-strings:drills-check',
    async buildStart() {
      const { checkDrills } = await load<{ checkDrills: (config: unknown) => string[] }>(SCHEMA);
      const drills = config ?? (await load<{ DRILLS: unknown }>(CONFIG)).DRILLS;
      const problems = checkDrills(drills);
      if (problems.length > 0) {
        this.error(`Bad practice drills (${CONFIG}):\n${problems.join('\n')}`);
      }
    },
  };
}
