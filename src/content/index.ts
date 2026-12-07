// Lesson content (docs/PLAN.md sections 3 and 8): the schemas, the registry and the diagrams.
export { Card, cardsFromContent, type MdxContent } from './cards';
export { FIXTURE_LESSON_ID, contentRegistry } from './content';
export * from './diagrams';
export { createRegistry, type ContentRegistry, type Unit } from './registry';
export {
  UNIT_COLORS,
  lessonSchema,
  lessonSummarySchema,
  unitSchema,
  type LessonFrontmatter,
  type LessonSummary,
  type UnitMeta,
} from './schema';
