import { z } from 'zod';
import { FLAT_NAMES, SHARP_NAMES, type PitchClass, type ScaleId, type TuningId } from '../theory';

// The persisted records of docs/PLAN.md section 4, as zod schemas: every read and every import is
// checked against them, so bad data falls back to defaults instead of reaching the app.

/** Bumped when a stored shape changes; each bump gets a migration in ./migrations. */
export const SCHEMA_VERSION = 1;

/** updatedAt of a record never saved: older than anything, so any real save wins a merge. */
export const EPOCH = new Date(0).toISOString();

const count = z.number().int().min(0);
/** A local calendar day, YYYY-MM-DD. */
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** A day, or '' for never. */
const dayOrNever = z.union([z.literal(''), day]);
const timestamp = z.string().min(1);

const TUNING_IDS = ['standard', 'dropD', 'facgce'] as const satisfies readonly TuningId[];

export const settingsSchema = z.object({
  tuning: z.enum(TUNING_IDS),
  labels: z.enum(['names', 'degrees', 'none']),
  sound: z.boolean(),
  guitarSound: z.enum(['clean', 'overdrive', 'highGain']),
  /** 0 to 1. */
  volume: z.number().min(0).max(1),
  accidentals: z.enum(['sharps', 'flats', 'auto']),
  fretCount: z.union([z.literal(12), z.literal(15), z.literal(22), z.literal(24)]),
  reduceMotion: z.boolean(),
  updatedAt: timestamp,
});
export type Settings = z.infer<typeof settingsSchema>;
export type GuitarSound = Settings['guitarSound'];

const SCALE_IDS = [
  'major',
  'naturalMinor',
  'minorPent',
  'majorPent',
  'blues',
  'harmonicMinor',
  'dorian',
  'phrygian',
  'lydian',
  'mixolydian',
  'locrian',
] as const satisfies readonly ScaleId[];

/** Jam mode's picks (docs/PLAN.md section 9). Position: the whole neck, a pentatonic box or a 3NPS area. */
export const jamSchema = z.object({
  // Only the plain sharp and flat names: the screen respells them, and Fbb would not spell.
  root: z.custom<PitchClass>(
    (v) => SHARP_NAMES.includes(v as PitchClass) || FLAT_NAMES.includes(v as PitchClass),
  ),
  scale: z.enum(SCALE_IDS),
  tuning: z.enum(TUNING_IDS),
  position: z.string().regex(/^(all|box[1-5]|3nps[1-7])$/),
  labels: z.enum(['names', 'degrees', 'none']),
  updatedAt: timestamp,
});
export type Jam = z.infer<typeof jamSchema>;

export const DAILY_GOALS = [10, 20, 30, 50] as const;

export const progressSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  completedLessons: z.record(
    z.string(),
    z.object({
      firstAt: timestamp,
      bestAccuracy: z.number().min(0).max(1),
      timesDone: count,
    }),
  ),
  xp: z.object({ total: count, byDay: z.record(day, count) }),
  streak: z.object({
    current: count,
    longest: count,
    lastActiveDay: dayOrNever,
    freezes: z.number().int().min(0).max(2),
  }),
  hearts: z.object({
    current: z.number().int().min(0).max(5),
    max: z.literal(5),
    lastRefillDay: dayOrNever,
  }),
  dailyGoalXp: z.union(DAILY_GOALS.map((goal) => z.literal(goal))),
  updatedAt: timestamp,
});
export type Progress = z.infer<typeof progressSchema>;
export type DailyGoal = Progress['dailyGoalXp'];

export const srsItemSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['note', 'interval', 'scaleDegree', 'keyChord', 'shape']),
  /** Leitner box. */
  box: z.union(([0, 1, 2, 3, 4, 5] as const).map((box) => z.literal(box))),
  due: timestamp,
  seen: count,
  correct: count,
  lastAt: timestamp,
  updatedAt: timestamp,
});
export type SrsItem = z.infer<typeof srsItemSchema>;

export const QUESTION_TYPES = [
  'findNote',
  'nameNote',
  'buildInterval',
  'nameInterval',
  'completeScale',
  'spellScale',
  'spellChord',
  'keyQuestion',
  'placeShape',
  'multipleChoice',
] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const attemptSchema = z.object({
  id: z.string().min(1),
  at: timestamp,
  questionType: z.enum(QUESTION_TYPES),
  srsItemId: z.string().min(1).optional(),
  correct: z.boolean(),
  ms: count,
  source: z.enum(['lesson', 'practice', 'review', 'refill']),
});
export type Attempt = z.infer<typeof attemptSchema>;

export const defaultSettings = (): Settings => ({
  tuning: 'standard',
  labels: 'degrees',
  sound: true,
  guitarSound: 'clean',
  volume: 0.8,
  accidentals: 'auto',
  fretCount: 22,
  reduceMotion: false,
  updatedAt: EPOCH,
});

export const defaultJam = (): Jam => ({
  root: 'E',
  scale: 'minorPent',
  tuning: 'standard',
  position: 'all',
  labels: 'degrees',
  updatedAt: EPOCH,
});

/** Section 5: hearts start full, the daily goal is 20 XP. */
export const defaultProgress = (): Progress => ({
  schemaVersion: SCHEMA_VERSION,
  completedLessons: {},
  xp: { total: 0, byDay: {} },
  streak: { current: 0, longest: 0, lastActiveDay: '', freezes: 0 },
  hearts: { current: 5, max: 5, lastRefillDay: '' },
  dailyGoalXp: 20,
  updatedAt: EPOCH,
});
