// The gamification rules of docs/PLAN.md section 5 (F10.1): XP by day, the daily goal, the streak
// with freezes and the daily heart refill. Pure: the caller passes the time and saves the result.
//
// Days are local calendar days (YYYY-MM-DD from localDay). Gaps between days are counted on the
// keys themselves, never from milliseconds, so a 23- or 25-hour DST day is still one day.
import type { Progress } from '../storage';
import { localDay } from './lessonRecord';
import { MAX_HEARTS } from './session';

/** A freeze is earned every this many days of streak. */
export const FREEZE_EVERY = 7;
/** Freezes banked at most. */
export const MAX_FREEZES = 2;
/** Streak lengths that get the big celebration. */
export const STREAK_MILESTONES = [7, 30, 100] as const;
export type StreakMilestone = (typeof STREAK_MILESTONES)[number];

const DAY_MS = 86_400_000;

/** A day key as a UTC midnight, where every day is 24 hours long. */
function dayIndex(day: string): number {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

/** Calendar days from one day key to another: 1 for consecutive days, negative going back. */
export const dayGap = (from: string, to: string): number => dayIndex(to) - dayIndex(from);

/** The day key n days after this one. */
export function addDays(day: string, n: number): string {
  return new Date((dayIndex(day) + n) * DAY_MS).toISOString().slice(0, 10);
}

/** XP earned on the local day of `now`. */
export const todayXp = (progress: Progress, now: Date): number =>
  progress.xp.byDay[localDay(now)] ?? 0;

type Streak = Progress['streak'];

/**
 * The streak once the days missed before `today` are dealt with: each missed day uses a freeze;
 * without enough freezes the streak goes back to 0 and the freezes are kept. A day covered by a
 * freeze counts as active, so lastActiveDay moves to yesterday.
 */
function settleStreak(streak: Streak, today: string): { streak: Streak; used: number } {
  if (streak.current === 0 || streak.lastActiveDay === '') return { streak, used: 0 };
  const missed = dayGap(streak.lastActiveDay, today) - 1;
  if (missed <= 0) return { streak, used: 0 };
  if (missed > streak.freezes) return { streak: { ...streak, current: 0 }, used: 0 };
  return {
    streak: { ...streak, freezes: streak.freezes - missed, lastActiveDay: addDays(today, -1) },
    used: missed,
  };
}

export type SettleResult = {
  progress: Progress;
  /** Freezes used up to cover missed days. */
  freezesUsed: number;
  /** A streak above 0 went back to 0. */
  streakLost: boolean;
};

/**
 * The start of a day: missed days use freezes or end the streak, and the hearts fill up once per
 * local day. Run it when the app opens and before a lesson; running it again changes nothing.
 */
export function settleDay(progress: Progress, now: Date): SettleResult {
  const today = localDay(now);
  const { streak, used } = settleStreak(progress.streak, today);
  const { hearts } = progress;
  const refill = hearts.lastRefillDay === '' || dayGap(hearts.lastRefillDay, today) > 0;
  const changed = streak !== progress.streak || refill;
  return {
    progress: changed
      ? {
          ...progress,
          streak,
          hearts: refill ? { ...hearts, current: MAX_HEARTS, lastRefillDay: today } : hearts,
        }
      : progress,
    freezesUsed: used,
    streakLost: progress.streak.current > 0 && streak.current === 0,
  };
}

export type GoalResult = {
  progress: Progress;
  /** Today's goal was reached just now: the streak went up by one. */
  goalReached: boolean;
  /** A freeze was added to the bank. */
  freezeEarned: boolean;
  /** The streak just reached 7, 30 or 100 days. */
  milestone: StreakMilestone | null;
};

/**
 * Counts today for the streak if today's XP has reached the daily goal and today isn't counted yet.
 * Every FREEZE_EVERY days of streak earn a freeze while there is room in the bank.
 */
export function reachGoal(progress: Progress, now: Date): GoalResult {
  const today = localDay(now);
  const { streak } = settleStreak(progress.streak, today);
  // Day keys sort as strings: today, or a later day after the clock was set back, is counted; ''
  // (never active) sorts first.
  const counted = streak.lastActiveDay >= today;
  if (counted || todayXp(progress, now) < progress.dailyGoalXp) {
    return {
      progress: streak === progress.streak ? progress : { ...progress, streak },
      goalReached: false,
      freezeEarned: false,
      milestone: null,
    };
  }
  const current = streak.current + 1;
  const freezeEarned = current % FREEZE_EVERY === 0 && streak.freezes < MAX_FREEZES;
  const milestone = STREAK_MILESTONES.find((m) => m === current) ?? null;
  return {
    progress: {
      ...progress,
      streak: {
        current,
        longest: Math.max(streak.longest, current),
        lastActiveDay: today,
        freezes: streak.freezes + (freezeEarned ? 1 : 0),
      },
    },
    goalReached: true,
    freezeEarned,
    milestone,
  };
}

/** Adds XP to the total and to today (practice and review: 1 per correct answer), then the goal. */
export function awardXp(progress: Progress, xp: number, now: Date): GoalResult {
  const amount = Math.max(0, Math.round(xp));
  const day = localDay(now);
  const { total, byDay } = progress.xp;
  return reachGoal(
    {
      ...progress,
      xp: { total: total + amount, byDay: { ...byDay, [day]: (byDay[day] ?? 0) + amount } },
    },
    now,
  );
}

export type StreakStatus = {
  /** The streak as it stands now: 0 if missed days ran past the freezes. */
  current: number;
  /** Today already counts. */
  activeToday: boolean;
};

/** What the streak flame shows. Reads only: settleDay saves the freezes used. */
export function streakStatus(progress: Progress, now: Date): StreakStatus {
  const today = localDay(now);
  const { streak } = settleStreak(progress.streak, today);
  return { current: streak.current, activeToday: streak.lastActiveDay === today };
}

/**
 * Finishing this lesson completes its unit for the first time (the big celebration): it is in the
 * unit, it wasn't done before, and every other lesson of the unit was.
 */
export function completesUnit(
  completedBefore: Progress['completedLessons'],
  lessonId: string,
  unitLessonIds: readonly string[],
): boolean {
  return (
    unitLessonIds.includes(lessonId) &&
    !(lessonId in completedBefore) &&
    unitLessonIds.every((id) => id === lessonId || id in completedBefore)
  );
}
