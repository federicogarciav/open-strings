// Which drill levels are open (docs/PLAN.md F11.1): the drill config names lessons by their Learn
// path number, so the lessons done are turned into those numbers first. Pure, no React.
import type { ContentRegistry } from '../../content';
import {
  highestUnlocked,
  levelStates,
  DRILLS,
  type Difficulty,
  type Drill,
  type LevelState,
} from '../../engine';
import type { Progress } from '../../storage';
import { learnPath } from '../learn/path';

type Content = Pick<ContentRegistry, 'units' | 'lessonSummary'>;

/** The path numbers ("1.5") of the lessons done that are on the Learn path. */
export function completedLessonNumbers(
  progress: Pick<Progress, 'completedLessons'>,
  content: Content,
): Set<string> {
  const { units } = learnPath(progress, content);
  return new Set(
    units.flatMap((u) => u.lessons.filter((l) => l.state === 'completed').map((l) => l.number)),
  );
}

export type DrillLock = {
  drill: Drill;
  levels: LevelState[];
  /** How many levels are open. */
  open: number;
  /** The level the picker starts on; null while every level is locked. */
  highest: Difficulty | null;
};

/** Every drill with its levels open or locked. */
export function drillLocks(
  progress: Pick<Progress, 'completedLessons'>,
  content: Content,
): DrillLock[] {
  const done = completedLessonNumbers(progress, content);
  return DRILLS.map((drill) => {
    const levels = levelStates(drill, done);
    return {
      drill,
      levels,
      open: levels.filter((l) => l.unlocked).length,
      highest: highestUnlocked(drill, done),
    };
  });
}
