// The content registry (docs/PLAN.md F8.1). Units and lesson summaries are known at startup so the
// Learn path can draw itself; a lesson's quiz and cards load when it opens, one chunk per unit.
import { z } from 'zod';
import type { Lesson } from '../lesson/types';
import { cardsFromContent, type MdxContent } from './cards';
import {
  lessonSchema,
  lessonSummarySchema,
  unitSchema,
  type LessonSummary,
  type UnitMeta,
} from './schema';

export type UnitEntry = { path: string; data: unknown };
export type LessonModule = { meta: unknown; Content: MdxContent };
export type LessonEntry = {
  path: string;
  summary: unknown;
  load: () => Promise<LessonModule>;
};

/** A unit as section 4 describes it, with its lessons in order. */
export type Unit = UnitMeta & { lessonIds: string[] };

export type ContentRegistry = {
  units: Unit[];
  lessonSummary(id: string): LessonSummary | undefined;
  /** The whole lesson, loaded once; undefined for an id no lesson has. */
  loadLesson(id: string): Promise<Lesson | undefined>;
};

function parseIn<T>(schema: z.ZodType<T>, data: unknown, path: string): T {
  const result = schema.safeParse(data);
  if (!result.success) throw new Error(`${path}: ${z.prettifyError(result.error)}`);
  return result.data;
}

const byOrder = (a: { order: number }, b: { order: number }) => a.order - b.order;

export function createRegistry(
  sources: { units: UnitEntry[]; lessons: LessonEntry[] },
  components: Record<string, unknown> = {},
): ContentRegistry {
  const lessons = new Map<string, { summary: LessonSummary; entry: LessonEntry }>();
  for (const entry of sources.lessons) {
    const summary = parseIn(lessonSummarySchema, entry.summary, entry.path);
    if (lessons.has(summary.id)) throw new Error(`${entry.path}: lesson id ${summary.id} is taken`);
    lessons.set(summary.id, { summary, entry });
  }
  const summaries = [...lessons.values()].map((l) => l.summary).sort(byOrder);
  const units = sources.units
    .map((u) => parseIn(unitSchema, u.data, u.path))
    .sort(byOrder)
    .map((meta) => ({
      ...meta,
      lessonIds: summaries.filter((s) => s.unit === meta.id).map((s) => s.id),
    }));

  const loaded = new Map<string, Promise<Lesson>>();
  async function load({ summary, entry }: { summary: LessonSummary; entry: LessonEntry }) {
    const { meta, Content } = await entry.load();
    const { unit, ...lesson } = parseIn(lessonSchema, meta, entry.path);
    if (lesson.id !== summary.id) throw new Error(`${entry.path}: id changed while loading`);
    return { ...lesson, unitId: unit, cards: cardsFromContent(Content, components) };
  }

  return {
    units,
    lessonSummary: (id) => lessons.get(id)?.summary,
    loadLesson(id) {
      const found = lessons.get(id);
      if (!found) return Promise.resolve(undefined);
      let lesson = loaded.get(id);
      if (!lesson) {
        lesson = load(found);
        // A failed load can be tried again (a dropped connection, say).
        lesson.catch(() => loaded.delete(id));
        loaded.set(id, lesson);
      }
      return lesson;
    },
  };
}
