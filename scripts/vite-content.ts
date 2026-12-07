// Vite plugins for lesson content (docs/PLAN.md F8.1).
// - `*.mdx` compiles with @mdx-js/rollup; remark-frontmatter keeps the YAML block out of the body.
// - `*.mdx?summary` is a lesson's path fields (id, unit, order, title, goals, xp), for the first load.
// - `*.mdx?meta` is its whole frontmatter, quiz included, loaded with the lesson.
// - `*.yaml` (unit.yaml) becomes a JSON module.
// The YAML is parsed here at build time, so the app ships no YAML parser. The registry checks every
// value with zod when it reads it.
import { readFile } from 'node:fs/promises';
import mdx from '@mdx-js/rollup';
import remarkFrontmatter from 'remark-frontmatter';
import type { Plugin } from 'vite';
import { SUMMARY_FIELDS, parseYaml, splitFrontmatter } from '../src/content/build/frontmatter';

export { contentChunk } from '../src/content/build/frontmatter';

const FRONTMATTER_QUERY = /\?(summary|meta)$/;

export function contentPlugins(): Plugin[] {
  const compileMdx = mdx({ remarkPlugins: [remarkFrontmatter] }) as Plugin & {
    transform: (this: unknown, code: string, id: string) => Promise<{ code: string } | undefined>;
  };
  return [
    {
      name: 'open-strings:content-data',
      enforce: 'pre',
      async load(id) {
        const [file = '', query] = id.split('?');
        if (file.endsWith('.yaml') && query === undefined) {
          const data = parseYaml(await readFile(file, 'utf8'), file);
          return `export default ${JSON.stringify(data)};`;
        }
        if (file.endsWith('.mdx') && (query === 'summary' || query === 'meta')) {
          this.addWatchFile(file);
          const { data } = splitFrontmatter(await readFile(file, 'utf8'), file);
          const picked =
            query === 'meta'
              ? data
              : Object.fromEntries(
                  SUMMARY_FIELDS.filter((k) => k in data).map((k) => [k, data[k]]),
                );
          return `export default ${JSON.stringify(picked)};`;
        }
        return null;
      },
    },
    {
      ...compileMdx,
      enforce: 'pre',
      // The frontmatter modules above are already JavaScript, not MDX.
      transform(code, id) {
        if (FRONTMATTER_QUERY.test(id)) return null;
        return compileMdx.transform.call(this, code, id);
      },
    },
  ];
}
