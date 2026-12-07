// What the Learn path draws (docs/PLAN.md F9.2): units with their progress, and each lesson's state
// from lessonState (F9.1) with the number and title the screen shows. Pure, no React.
import type { ContentRegistry, UnitMeta } from '../../content';
import { lessonState, type LessonState, type PathLesson } from '../../engine';
import type { Progress } from '../../storage';

export type PathNode = PathLesson & {
  /** "2.3": unit number, then the lesson's place in it. */
  number: string;
  title: string;
};

export type PathUnit = {
  id: string;
  number: number;
  title: string;
  summary: string;
  /** The unit's color as a token reference. */
  color: string;
  done: number;
  total: number;
  lessons: PathNode[];
};

export type LearnPath = {
  units: PathUnit[];
  /** The lesson Start opens. Null once everything is done. */
  current: PathNode | null;
  done: boolean;
};

export type { LessonState };

// Unit colors are the degree colors by finish name (section 7), plus gold.
const UNIT_COLOR_TOKENS: Record<UnitMeta['color'], string> = {
  cherry: 'var(--degree-root)',
  mustard: 'var(--degree-third)',
  pelhamBlue: 'var(--degree-fifth)',
  invernessGreen: 'var(--degree-seventh)',
  nickel: 'var(--degree-other)',
  seafoam: 'var(--degree-blue)',
  gold: 'var(--gold)',
};

export const unitColor = (color: UnitMeta['color']): string => UNIT_COLOR_TOKENS[color];

export function learnPath(
  progress: Pick<Progress, 'completedLessons'>,
  content: Pick<ContentRegistry, 'units' | 'lessonSummary'>,
): LearnPath {
  const state = lessonState(progress, content);
  const byId = new Map(state.lessons.map((l) => [l.id, l]));
  let current: PathNode | null = null;

  const units = content.units.map((unit, u): PathUnit => {
    const lessons = unit.lessonIds.map((id, i): PathNode => {
      const node: PathNode = {
        ...byId.get(id)!,
        number: `${u + 1}.${i + 1}`,
        title: content.lessonSummary(id)?.title ?? id,
      };
      if (node.state === 'current') current = node;
      return node;
    });
    return {
      id: unit.id,
      number: u + 1,
      title: unit.title,
      summary: unit.summary,
      color: unitColor(unit.color),
      done: lessons.filter((l) => l.state === 'completed').length,
      total: lessons.length,
      lessons,
    };
  });

  return { units, current, done: state.done };
}

/** What a tap on a locked lesson says: lessons open in order, and which one is next. */
export function nextUpMessage(path: LearnPath): string {
  const next = path.current;
  return next
    ? `Lessons open in order. Next up: ${next.number} ${next.title}.`
    : 'Every lesson is done.';
}
