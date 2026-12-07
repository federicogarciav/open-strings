// What a lesson writes (docs/PLAN.md F7.3, section 5): the completion, its XP and hearts, and the
// SRS items for the facts it asked about. Pure: the lesson player saves the results through the
// stores and repositories.
import type { Progress, SrsItem } from '../storage';
import { MAX_HEARTS } from './session';

/** Section 5: a lesson with no mistakes gives this much on top of its XP. */
export const NO_MISTAKE_BONUS = 5;

/** Section 5: the lesson's XP, +5 with no mistakes, half on a replay. */
export function lessonXp({
  base,
  mistakes,
  replay,
}: {
  base: number;
  mistakes: number;
  replay: boolean;
}): number {
  const full = base + (mistakes === 0 ? NO_MISTAKE_BONUS : 0);
  return replay ? Math.round(full / 2) : full;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** The local calendar day, YYYY-MM-DD: the key for XP by day. */
export const localDay = (d: Date): string =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Progress after finishing a lesson. A new object; updatedAt is the repository's job. */
export function recordLesson(
  progress: Progress,
  r: { lessonId: string; accuracy: number; xp: number; hearts: number; at: Date },
): Progress {
  const before = progress.completedLessons[r.lessonId];
  const day = localDay(r.at);
  return {
    ...progress,
    completedLessons: {
      ...progress.completedLessons,
      [r.lessonId]: before
        ? {
            firstAt: before.firstAt,
            bestAccuracy: Math.max(before.bestAccuracy, r.accuracy),
            timesDone: before.timesDone + 1,
          }
        : { firstAt: r.at.toISOString(), bestAccuracy: r.accuracy, timesDone: 1 },
    },
    xp: {
      total: progress.xp.total + r.xp,
      byDay: { ...progress.xp.byDay, [day]: (progress.xp.byDay[day] ?? 0) + r.xp },
    },
    hearts: {
      ...progress.hearts,
      current: Math.min(MAX_HEARTS, Math.max(0, r.hearts)),
    },
  };
}

type SrsKind = SrsItem['kind'];

/** Item id prefixes (section 4 and the generators) and the kind each one is. */
const KIND_BY_PREFIX: Record<string, SrsKind> = {
  note: 'note',
  interval: 'interval',
  scaleDegree: 'scaleDegree',
  key: 'keyChord',
  shape: 'shape',
};

/** The kind of an SRS item from its id ("key:G:IV" is a keyChord), or null if unknown. */
export function srsKind(itemId: string): SrsKind | null {
  const [prefix = '', ...rest] = itemId.split(':');
  if (rest.length === 0 || !Object.hasOwn(KIND_BY_PREFIX, prefix)) return null;
  return KIND_BY_PREFIX[prefix]!;
}

/**
 * The SRS item to create when a lesson question is answered (section 5): only the first time the
 * fact is seen, and only for the kinds in the lesson's srsTags. It starts in box 0, due now; the
 * scheduler (F12) moves it from there.
 */
export function newSrsItem(
  question: { srsItemId?: string },
  correct: boolean,
  srsTags: readonly string[],
  known: ReadonlySet<string>,
  now: Date,
): SrsItem | null {
  const id = question.srsItemId;
  if (id === undefined || known.has(id)) return null;
  const kind = srsKind(id);
  if (kind === null || !srsTags.includes(kind)) return null;
  const at = now.toISOString();
  return {
    id,
    kind,
    box: 0,
    due: at,
    seen: 1,
    correct: correct ? 1 : 0,
    lastAt: at,
    updatedAt: at,
  };
}
