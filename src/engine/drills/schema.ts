// The practice drill config's schema (docs/PLAN.md F11.1). zod checks the config at build (the
// drills-check Vite plugin and `npm run content:check`), including each level's params against the
// generator's own schema at that level's difficulty.
import { z } from 'zod';
import { TUNING_IDS, type TuningId } from '../../theory';
import { resolveParams } from '../generators/registry';
import { DIFFICULTIES, type Difficulty, type GeneratorId } from '../generators/types';
import { GENERATOR_IDS } from '../generators/registry';

/** One generator a level asks from, with params on top of the generator's defaults for the level. */
export type DrillGenerator = { generator: GeneratorId; params: Record<string, unknown> };

export type DrillLevel = {
  /** Also the difficulty the generators get (section 9 drill table). */
  level: Difficulty;
  /** What the level asks, as the drill table says it. */
  label: string;
  /** The Learn path lesson that opens the level, by its path number: "2.1". */
  unlockedBy: string;
  /** A level played in its own tuning (power chords in drop D); otherwise the current one. */
  tuning?: TuningId;
  /** The level's questions come from these, picked at random each time. */
  generators: DrillGenerator[];
};

export type Drill = { id: string; title: string; summary: string; levels: DrillLevel[] };

const text = z.string().trim().min(1);

/** "2.1": unit 1 to 12, then the lesson's place in the unit, from 1. */
export const LESSON_NUMBER = /^([1-9]|1[0-2])\.[1-9]\d*$/;

/** Orders path numbers: by unit, then by lesson ("2.10" comes after "2.9"). */
export function compareLessonNumbers(a: string, b: string): number {
  const [ua = 0, la = 0] = a.split('.').map(Number);
  const [ub = 0, lb = 0] = b.split('.').map(Number);
  return ua - ub || la - lb;
}

const generatorSchema = z.strictObject({
  generator: z.enum(GENERATOR_IDS as [GeneratorId, ...GeneratorId[]]),
  params: z.record(z.string(), z.unknown()),
});

const levelSchema = z.strictObject({
  level: z.union(DIFFICULTIES.map((d) => z.literal(d)) as [z.ZodLiteral<Difficulty>]),
  label: text,
  unlockedBy: z.string().regex(LESSON_NUMBER, 'use the lesson number on the Learn path, like 2.1'),
  tuning: z.enum(TUNING_IDS as [TuningId, ...TuningId[]]).optional(),
  generators: z.array(generatorSchema).min(1),
});

const drillSchema = z
  .strictObject({
    id: z.string().regex(/^[a-z][a-zA-Z]*$/, 'use a camelCase id'),
    title: text,
    summary: text,
    levels: z.array(levelSchema),
  })
  .superRefine((drill, ctx) => {
    const numbers = drill.levels.map((l) => l.level);
    if (numbers.join() !== DIFFICULTIES.join()) {
      ctx.addIssue({ code: 'custom', path: ['levels'], message: 'needs levels 1 to 5, in order' });
      return;
    }
    drill.levels.forEach((level, i) => {
      const below = drill.levels[i - 1];
      if (below && compareLessonNumbers(level.unlockedBy, below.unlockedBy) < 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['levels', i, 'unlockedBy'],
          message: `lesson ${level.unlockedBy} comes before level ${below.level}'s lesson ${below.unlockedBy}`,
        });
      }
      level.generators.forEach(({ generator, params }, g) => {
        try {
          resolveParams(generator, params, level.level);
        } catch (err) {
          ctx.addIssue({
            code: 'custom',
            path: ['levels', i, 'generators', g, 'params'],
            message: `${generator} at level ${level.level} refuses these params: ${err instanceof Error ? err.message : String(err)}`,
          });
        }
      });
    });
  });

export const drillsSchema = z
  .array(drillSchema)
  .min(1)
  .superRefine((drills, ctx) => {
    const seen = new Set<string>();
    drills.forEach((drill, i) => {
      if (seen.has(drill.id)) {
        ctx.addIssue({ code: 'custom', path: [i, 'id'], message: 'two drills have the same id' });
      }
      seen.add(drill.id);
    });
  });

type Checked = { drills: Drill[]; problems: [] } | { drills: null; problems: string[] };

function check(config: unknown): Checked {
  const result = drillsSchema.safeParse(config);
  if (result.success) return { drills: result.data as Drill[], problems: [] };
  return {
    drills: null,
    problems: result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`),
  };
}

/** Every problem in the config as "path: message"; empty when it is fine. */
export const checkDrills = (config: unknown): string[] => check(config).problems;

/** The config, checked. Throws with every problem listed. */
export function parseDrills(config: unknown): Drill[] {
  const { drills, problems } = check(config);
  if (drills === null) throw new Error(`Bad drill config:\n${problems.join('\n')}`);
  return drills;
}
