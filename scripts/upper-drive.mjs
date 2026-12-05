// Usage: node scripts/upper-drive.mjs <cli.js> [args...]
// Runs a Node CLI from the project root with an upper-case Windows drive letter. VS Code can open a
// terminal in `c:\...`; started from there, Vitest loads itself twice (as `c:` and `C:`) and every
// Node test fails with "failed to find the current suite", and Stryker finds no tests at all.
// No effect on other systems.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const root = process.cwd().replace(/^[a-z]:/, (drive) => drive.toUpperCase());
const [cli, ...args] = process.argv.slice(2);
const { status } = spawnSync(process.execPath, [join(root, cli), ...args], {
  cwd: root,
  stdio: 'inherit',
});
process.exit(status ?? 1);
