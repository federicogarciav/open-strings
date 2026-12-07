// Build-time content parsing (docs/PLAN.md section 8). Runs in Node only: the Vite content plugin,
// `npm run content:check` and the e2e tests use it. The app never imports this folder, so the YAML
// parser stays out of the bundle.
import { parse } from 'yaml';

/** The frontmatter fields the Learn path needs up front; the rest loads with the lesson. */
export const SUMMARY_FIELDS = ['id', 'unit', 'order', 'title', 'goals', 'xp'] as const;

/**
 * The build chunk a content module goes in: one per unit folder, one for the fixtures. Summaries
 * and unit.yaml files stay in the first load (null), since the Learn path draws from them.
 */
export function contentChunk(id: string): string | null {
  if (id.includes('?summary') || !/\.mdx(\?meta)?$/.test(id)) return null;
  const match = /\/content\/(?:units\/([^/]+)|(fixtures))\/[^/]+$/.exec(id.replaceAll('\\', '/'));
  return match ? `content-${match[1] ?? match[2]}` : null;
}

const isMap = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Parses a YAML file that must hold a map, such as a unit.yaml. */
export function parseYaml(text: string, file: string): Record<string, unknown> {
  let value: unknown;
  try {
    value = parse(text);
  } catch (e) {
    throw new Error(`${file}: ${(e as Error).message}`, { cause: e });
  }
  if (!isMap(value)) throw new Error(`${file}: expected a map of fields`);
  return value;
}

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

export type SplitLesson = {
  /** The parsed YAML block. */
  data: Record<string, unknown>;
  /** Everything after the closing `---`. */
  body: string;
  /** The 1-based line the body starts on, for error messages. */
  bodyLine: number;
};

/** Splits a lesson MDX file into its frontmatter (parsed) and its body. */
export function splitFrontmatter(source: string, file = 'lesson'): SplitLesson {
  const match = FRONTMATTER.exec(source);
  if (!match) throw new Error(`${file}: no frontmatter (a --- block at the top)`);
  const data = parseYaml(match[1]!, file);
  const head = match[0];
  return {
    data,
    body: source.slice(head.length),
    bodyLine: head.split('\n').length,
  };
}
