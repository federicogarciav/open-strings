// The Learn path's lesson states (docs/PLAN.md F9.1, section 5). Lessons unlock strictly in order:
// a lesson opens when the one before it on the path is done, and a unit's first lesson also needs
// the previous unit's checkpoint. Pure: the path UI passes in progress and the content.
import type { Progress } from '../storage';
import { lessonXp } from './lessonRecord';

export type LessonState = 'locked' | 'available' | 'current' | 'completed';

/** What the path needs from the content. The content registry has this shape. */
export type PathContent = {
  units: readonly { id: string; checkpointLessonId: string; lessonIds: readonly string[] }[];
  lessonSummary(id: string): { xp: number } | undefined;
};

export type PathLesson = {
  id: string;
  unitId: string;
  state: LessonState;
  /** Done before, so playing it again is a replay. */
  replay: boolean;
  /** The XP a run with no mistakes pays now: half on a replay. */
  xp: number;
};

export type PathState = {
  /** Every lesson, in path order. */
  lessons: PathLesson[];
  /** The lesson Start opens: the first one not yet done. Null once everything is done. */
  current: PathLesson | null;
  done: boolean;
};

/**
 * Each lesson's state. Current is the first lesson not yet done; it is always open, since every
 * lesson before it is done. Any other lesson that is open but not done is available, which only
 * happens when content is added or moved after the fact. A lesson done before stays completed
 * wherever new content lands.
 */
export function lessonState(
  progress: Pick<Progress, 'completedLessons'>,
  content: PathContent,
): PathState {
  const isDone = (id: string) => Object.hasOwn(progress.completedLessons, id);
  const lessons: PathLesson[] = [];
  let current: PathLesson | null = null;
  // The lesson before this one on the path, and the previous unit's checkpoint. Both are null for
  // the very first lesson, which is always open.
  let before: string | null = null;
  let checkpoint: string | null = null;

  for (const unit of content.units) {
    const ids = unit.lessonIds;
    if (ids.length === 0) continue;
    ids.forEach((id, i) => {
      const replay = isDone(id);
      const open =
        (before === null || isDone(before)) && (i > 0 || checkpoint === null || isDone(checkpoint));
      before = id;
      const first = !replay && open && current === null;
      const summary = content.lessonSummary(id);
      const lesson: PathLesson = {
        id,
        unitId: unit.id,
        state: replay ? 'completed' : first ? 'current' : open ? 'available' : 'locked',
        replay,
        xp: summary ? lessonXp({ base: summary.xp, mistakes: 0, replay }) : 0,
      };
      if (first) current = lesson;
      lessons.push(lesson);
    });
    // A checkpoint id the unit doesn't have (content:check rejects it) falls back to its last lesson.
    checkpoint = ids.includes(unit.checkpointLessonId)
      ? unit.checkpointLessonId
      : ids[ids.length - 1]!;
  }

  return { lessons, current, done: current === null };
}
