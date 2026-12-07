// Practice drills at run time (docs/PLAN.md F11): which levels are open, the tuning a level plays
// in, and its next question. Pure: the Practice screen passes in what it knows.
import type { Tuning, TuningId } from '../../theory';
import { generateQuestion } from '../generators/registry';
import type { Difficulty, Question } from '../generators/types';
import { pick, type Rng } from '../rng';
import { MAX_DRAWS } from '../session';
import type { Drill, DrillLevel } from './schema';

export { compareLessonNumbers } from './schema';

/** Section 9: each drill uses the current tuning, unless the level is about one (drop D). */
export const levelTuning = (level: DrillLevel, current: TuningId): TuningId =>
  level.tuning ?? current;

/**
 * What a question asks, for the no-repeat rule: its generator and SRS fact (or prompt). Two
 * generators that share a fact (build and name an interval) may follow each other on it: with the
 * fact alone, a level of two facts would only alternate, and give the answer away.
 */
const askOf = (q: Question) => `${q.type}:${q.srsItemId ?? q.prompt}`;

function draw(level: DrillLevel, tuning: Tuning, rng: Rng): Question {
  const { generator, params } = pick(rng, level.generators);
  return generateQuestion(generator, params, tuning, rng, level.level);
}

/**
 * The level's next question, from one of its generators at the level's difficulty. One that asks
 * the same as the question before is drawn again, unless the level has nothing else to ask.
 */
export function drillQuestion(
  level: DrillLevel,
  tuning: Tuning,
  rng: Rng,
  previous?: Question,
): Question {
  let q = draw(level, tuning, rng);
  if (previous === undefined) return q;
  for (let n = 1; n < MAX_DRAWS && askOf(q) === askOf(previous); n++) {
    q = draw(level, tuning, rng);
  }
  return q;
}

export type LevelState = {
  level: Difficulty;
  /** Its lesson is done (section 9: drill levels unlock when the matching lesson is completed). */
  unlocked: boolean;
  /** The lesson that opens it, by path number. */
  unlockedBy: string;
};

/** Each level of the drill, open or locked, given the path numbers of the lessons done. */
export const levelStates = (drill: Drill, done: ReadonlySet<string>): LevelState[] =>
  drill.levels.map((l) => ({
    level: l.level,
    unlocked: done.has(l.unlockedBy),
    unlockedBy: l.unlockedBy,
  }));

/** The highest open level, the one the level picker starts on. Null while all are locked. */
export function highestUnlocked(drill: Drill, done: ReadonlySet<string>): Difficulty | null {
  const open = levelStates(drill, done).filter((s) => s.unlocked);
  return open.at(-1)?.level ?? null;
}
