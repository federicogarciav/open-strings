// The Profile stats (docs/PLAN.md F10.3): streak, longest, 30 days of XP, lessons done and accuracy
// by question type. Pure: derived from progress and the attempt log at a given time.
import { addDays, localDay, streakStatus } from '../../engine';
import { QUESTION_TYPES, type Attempt, type Progress, type QuestionType } from '../../storage';

/** What each question type is called on the Profile screen. */
export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  findNote: 'Find the note',
  nameNote: 'Name the note',
  buildInterval: 'Build an interval',
  nameInterval: 'Name the interval',
  completeScale: 'Complete the scale',
  spellScale: 'Spell the scale',
  spellChord: 'Spell the chord',
  keyQuestion: 'Keys',
  placeShape: 'Place the shape',
  multipleChoice: 'Concept checks',
};

/** Days in the XP chart, today included. */
export const XP_DAYS = 30;

export type TypeAccuracy = {
  type: QuestionType;
  correct: number;
  total: number;
  /** Rounded to a whole percent. */
  percent: number;
};

export type ProfileStats = {
  /** The streak as it stands now (0 once missed days ran past the freezes). */
  streak: number;
  activeToday: boolean;
  longest: number;
  lessonsDone: number;
  /** One entry per local day, oldest first, today last. */
  xpByDay: { day: string; xp: number }[];
  xpLast30Days: number;
  xpBestDay: number;
  /** Only the types answered at least once, in the order of QUESTION_TYPES. */
  accuracy: TypeAccuracy[];
};

export function profileStats(
  progress: Progress,
  attempts: readonly Attempt[],
  now: Date,
): ProfileStats {
  const today = localDay(now);
  const xpByDay = Array.from({ length: XP_DAYS }, (_, i) => {
    const day = addDays(today, i - (XP_DAYS - 1));
    return { day, xp: progress.xp.byDay[day] ?? 0 };
  });

  const tally = new Map<QuestionType, { correct: number; total: number }>();
  for (const a of attempts) {
    const t = tally.get(a.questionType) ?? { correct: 0, total: 0 };
    tally.set(a.questionType, { correct: t.correct + (a.correct ? 1 : 0), total: t.total + 1 });
  }
  const accuracy = QUESTION_TYPES.flatMap((type) => {
    const t = tally.get(type);
    return t ? [{ type, ...t, percent: Math.round((t.correct / t.total) * 100) }] : [];
  });

  const streak = streakStatus(progress, now);
  return {
    streak: streak.current,
    activeToday: streak.activeToday,
    longest: progress.streak.longest,
    lessonsDone: Object.keys(progress.completedLessons).length,
    xpByDay,
    xpLast30Days: xpByDay.reduce((sum, d) => sum + d.xp, 0),
    xpBestDay: Math.max(0, ...xpByDay.map((d) => d.xp)),
    accuracy,
  };
}
