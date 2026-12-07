import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contentPlugins } from '../../../scripts/vite-content';

// docs/PLAN.md F8.1: the first load carries a lesson's path fields only; its quiz comes with the
// lesson chunk. These run the real plugin hooks on the fixture lesson.

const FIXTURE = resolve('content/fixtures/low-e.mdx').replaceAll('\\', '/');
type Hook = (this: unknown, ...args: string[]) => Promise<unknown> | unknown;
const [data, mdx] = contentPlugins() as unknown as { load?: Hook; transform?: Hook }[];
const context = { addWatchFile: () => {} };

async function moduleValue(id: string): Promise<Record<string, unknown>> {
  const code = (await data!.load!.call(context, id)) as string;
  const json = /^export default (.*);$/s.exec(code)?.[1];
  if (json === undefined) throw new Error(`not a JSON module: ${code}`);
  return JSON.parse(json) as Record<string, unknown>;
}

describe('content plugins', () => {
  it('?summary holds only the path fields', async () => {
    const summary = await moduleValue(`${FIXTURE}?summary`);
    expect(Object.keys(summary).sort()).toEqual(['goals', 'id', 'order', 'title', 'unit', 'xp']);
    expect(summary.id).toBe('fixture-low-e');
  });

  it('?meta holds the whole frontmatter, quiz included', async () => {
    const meta = await moduleValue(`${FIXTURE}?meta`);
    expect(meta).toHaveProperty('quiz');
    expect(meta).toHaveProperty('srsTags');
    expect(meta.id).toBe('fixture-low-e');
  });

  it('leaves the lesson body and other files to the MDX compiler', async () => {
    expect(await data!.load!.call(context, FIXTURE)).toBeNull();
    expect(await data!.load!.call(context, resolve('index.html'))).toBeNull();
  });

  it('does not compile the frontmatter modules as MDX', async () => {
    expect(await mdx!.transform!.call({}, 'export default {};', `${FIXTURE}?summary`)).toBeNull();
    expect(await mdx!.transform!.call({}, 'export default {};', `${FIXTURE}?meta`)).toBeNull();
  });
});
