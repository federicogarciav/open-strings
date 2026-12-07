// `npm run content:check` (docs/PLAN.md sections 8 and 10, F8.3): reads every unit.yaml and lesson
// under content/ and checks them with src/content/build/check.ts. Exits 1 if anything is wrong.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { checkContent, type ContentFile } from '../src/content/build/check';
import { DRILLS } from '../src/engine/drills/config';
import { checkDrills } from '../src/engine/drills/schema';

const ROOT = 'content';

/** Files under a folder, as repo paths with forward slashes. */
function filesIn(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    return entry.isDirectory() ? filesIn(path) : [path];
  });
}

const paths = filesIn(ROOT).filter((p) => p.endsWith('.mdx') || p.endsWith('unit.yaml'));
const files: ContentFile[] = paths.map((path) => ({
  path,
  text: readFileSync(join(path), 'utf8'),
}));
const problems = [
  ...(await checkContent(files)),
  // The practice drills (F11.1) name generators and lessons too.
  ...checkDrills(DRILLS).map((message) => ({
    file: 'src/engine/drills/config.ts',
    rule: 'drills',
    message,
  })),
];

const lessons = paths.filter((p) => p.endsWith('.mdx')).length;
const units = paths.filter((p) => p.endsWith('unit.yaml')).length;
if (problems.length === 0) {
  console.log(
    `content:check: all good (${lessons} lesson files, ${units} units, fixtures included, ${DRILLS.length} drills).`,
  );
} else {
  for (const p of problems) console.error(`✖ ${p.file} [${p.rule}] ${p.message}`);
  console.error(
    `content:check: ${problems.length} problem(s) in ${lessons} lessons and ${units} units.`,
  );
  process.exit(1);
}
