import { fc, test } from '@fast-check/vitest';
import { expect } from 'vitest';
import { DAILY_GOALS, defaultProgress, type Progress } from '../storage';
import { MAX_FREEZES, awardXp, settleDay, streakStatus } from './gamification';
import { localDay } from './lessonRecord';

// docs/PLAN.md F10.1: whatever happens day to day (XP won, days skipped, the app opened with no
// practice, the goal changed), the streak is never negative, the longest is never below the
// current, and the freezes stay between 0 and 2.

type Step =
  | { kind: 'xp'; amount: number; hours: number }
  | { kind: 'open'; hours: number }
  | { kind: 'goal'; goal: Progress['dailyGoalXp'] };

const step: fc.Arbitrary<Step> = fc.oneof(
  fc.record({
    kind: fc.constant('xp' as const),
    amount: fc.integer({ min: -5, max: 60 }),
    // Up to 5 days later, sometimes a little earlier (a clock set back).
    hours: fc.integer({ min: -30, max: 120 }),
  }),
  fc.record({ kind: fc.constant('open' as const), hours: fc.integer({ min: 0, max: 120 }) }),
  fc.record({ kind: fc.constant('goal' as const), goal: fc.constantFrom(...DAILY_GOALS) }),
);

const valid = (p: Progress) => {
  expect(p.streak.current).toBeGreaterThanOrEqual(0);
  expect(p.streak.longest).toBeGreaterThanOrEqual(p.streak.current);
  expect(p.streak.freezes).toBeGreaterThanOrEqual(0);
  expect(p.streak.freezes).toBeLessThanOrEqual(MAX_FREEZES);
  expect(Number.isInteger(p.streak.current)).toBe(true);
  expect(p.xp.total).toBeGreaterThanOrEqual(0);
  expect(p.hearts.current).toBeGreaterThanOrEqual(0);
  expect(p.hearts.current).toBeLessThanOrEqual(p.hearts.max);
};

test.prop([fc.array(step, { maxLength: 60 }), fc.integer({ min: 0, max: 3 * 365 })])(
  'streak never negative, longest >= current, freezes 0..2',
  (steps, startDay) => {
    let p = defaultProgress();
    let now = new Date(2026, 0, 1 + startDay, 12).getTime();
    for (const s of steps) {
      if (s.kind === 'goal') {
        p = { ...p, dailyGoalXp: s.goal };
        continue;
      }
      now += s.hours * 3_600_000;
      const date = new Date(now);
      p = s.kind === 'xp' ? awardXp(p, s.amount, date).progress : settleDay(p, date).progress;
      valid(p);
      const status = streakStatus(p, date);
      expect(status.current).toBeGreaterThanOrEqual(0);
      expect(status.current).toBeLessThanOrEqual(p.streak.longest);
      if (p.streak.lastActiveDay === localDay(date)) expect(status.activeToday).toBe(true);
    }
  },
);
