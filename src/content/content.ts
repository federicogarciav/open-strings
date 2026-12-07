// The app's lessons: every unit folder under content/units, plus the fixture lesson the player is
// tested with (content/fixtures). Vite finds the files at build time (scripts/vite-content.ts).
import type { MdxContent } from './cards';
import { MDX_COMPONENTS } from './diagrams';
import { createRegistry, type LessonEntry, type UnitEntry } from './registry';

const unitFiles = import.meta.glob('/content/units/*/unit.yaml', {
  eager: true,
  import: 'default',
});
const summaries = import.meta.glob('/content/{units/*,fixtures}/*.mdx', {
  eager: true,
  import: 'default',
  query: '?summary',
});
const metas = import.meta.glob('/content/{units/*,fixtures}/*.mdx', {
  import: 'default',
  query: '?meta',
});
const bodies = import.meta.glob<MdxContent>('/content/{units/*,fixtures}/*.mdx', {
  import: 'default',
});

const units: UnitEntry[] = Object.entries(unitFiles).map(([path, data]) => ({ path, data }));
const lessons: LessonEntry[] = Object.entries(summaries).map(([path, summary]) => ({
  path,
  summary,
  load: async () => {
    const [meta, Content] = await Promise.all([metas[path]!(), bodies[path]!()]);
    return { meta, Content };
  },
}));

export const contentRegistry = createRegistry({ units, lessons }, MDX_COMPONENTS);

/** The fixture lesson the player is built and tested with (content/fixtures/low-e.mdx). */
export const FIXTURE_LESSON_ID = 'fixture-low-e';
