// The content schemas (docs/PLAN.md sections 4 and 8): lesson frontmatter and unit.yaml.
import { z } from 'zod';
import { GENERATOR_IDS, type GeneratorId } from '../engine';
import { srsItemSchema } from '../storage/schema';
import type { SUMMARY_FIELDS } from './build/frontmatter';
import { TUNING_IDS, type TuningId } from '../theory';

/** Lowercase words joined by dashes: u2-l2-octave-shapes. */
const idSchema = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'use lowercase letters, digits and dashes');
const orderSchema = z.number().int().min(1);
const text = z.string().trim().min(1);

const staticQuestionSchema = z
  .strictObject({
    kind: z.literal('multipleChoice'),
    prompt: text,
    options: z
      .array(text)
      .min(2)
      .refine((o) => new Set(o).size === o.length, 'options must differ'),
    answer: z.number().int().min(0),
  })
  .refine((q) => q.answer < q.options.length, {
    message: 'answer must be the index of one of the options',
    path: ['answer'],
  });

const quizSpecSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('generated'),
    generator: z.enum(GENERATOR_IDS as [GeneratorId, ...GeneratorId[]]),
    params: z.record(z.string(), z.unknown()),
    count: z.number().int().min(1),
  }),
  z.strictObject({ type: z.literal('static'), question: staticQuestionSchema }),
]);

/** What the Learn path shows for a lesson. It ships in the first load; the rest doesn't. */
const summaryShape = {
  id: idSchema,
  unit: idSchema,
  order: orderSchema,
  title: text,
  goals: z.array(text).min(1),
  xp: z.number().int().min(0),
} satisfies Record<(typeof SUMMARY_FIELDS)[number], z.ZodType>;

/** A lesson's frontmatter (section 8). */
export const lessonSchema = z.strictObject({
  ...summaryShape,
  srsTags: z.array(srsItemSchema.shape.kind),
  quiz: z.array(quizSpecSchema).min(1),
  /** Asks the lesson in this tuning whatever the settings say (a drop D lesson, say). */
  tuning: z.enum(TUNING_IDS as [TuningId, ...TuningId[]]).optional(),
});

/** Only the summary fields of a lesson's frontmatter; anything else is dropped. */
export const lessonSummarySchema = z.object(summaryShape);

/**
 * Unit colors, by the guitar-finish names of section 7. A unit names one; the UI maps it to a
 * token, so no raw color ever lives in content.
 */
export const UNIT_COLORS = [
  'cherry',
  'mustard',
  'pelhamBlue',
  'invernessGreen',
  'nickel',
  'seafoam',
  'gold',
] as const;

/** A unit.yaml (section 8). */
export const unitSchema = z.strictObject({
  id: idSchema,
  order: orderSchema,
  title: text,
  summary: text,
  color: z.enum(UNIT_COLORS),
  checkpointLessonId: idSchema,
});

export type LessonFrontmatter = z.infer<typeof lessonSchema>;
export type LessonSummary = z.infer<typeof lessonSummarySchema>;
export type UnitMeta = z.infer<typeof unitSchema>;
