import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultProgress, type Progress } from '../storage';
import {
  FREEZE_EVERY,
  MAX_FREEZES,
  STREAK_MILESTONES,
  addDays,
  awardXp,
  completesUnit,
  dayGap,
  reachGoal,
  settleDay,
  streakStatus,
  todayXp,
} from './gamification';

// docs/PLAN.md F10.1 and section 5: XP, the daily goal, the streak with freezes and the daily heart
// refill. Days are local calendar days, so every test pins the clock (fake timers) and the time
// zone: the same instant is a different day in Bogota and in Tokyo, and a DST day is 23 or 25 hours.

const realTz = process.env.TZ;

/** Runs the test in this IANA time zone. Node re-reads TZ when it changes. */
function inZone(tz: string) {
  process.env.TZ = tz;
}

/** A local wall-clock time in the current zone, set as the system time and returned. */
function at(y: number, m: number, d: number, h = 12, min = 0): Date {
  vi.setSystemTime(new Date(y, m - 1, d, h, min));
  return new Date();
}

/** Progress with these fields changed. */
function progress(patch: {
  streak?: Partial<Progress['streak']>;
  hearts?: Partial<Progress['hearts']>;
  byDay?: Record<string, number>;
  goal?: Progress['dailyGoalXp'];
}): Progress {
  const p = defaultProgress();
  const byDay = patch.byDay ?? {};
  return {
    ...p,
    streak: { ...p.streak, ...patch.streak },
    hearts: { ...p.hearts, ...patch.hearts },
    xp: { total: Object.values(byDay).reduce((a, b) => a + b, 0), byDay },
    dailyGoalXp: patch.goal ?? p.dailyGoalXp,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  inZone('America/Bogota');
});

afterEach(() => {
  vi.useRealTimers();
  if (realTz === undefined) delete process.env.TZ;
  else process.env.TZ = realTz;
});

describe('constants', () => {
  it('match section 5', () => {
    expect(FREEZE_EVERY).toBe(7);
    expect(MAX_FREEZES).toBe(2);
    expect(STREAK_MILESTONES).toEqual([7, 30, 100]);
  });
});

describe('dayGap and addDays', () => {
  it('count calendar days between day keys', () => {
    expect(dayGap('2026-12-07', '2026-12-07')).toBe(0);
    expect(dayGap('2026-12-06', '2026-12-07')).toBe(1);
    expect(dayGap('2026-12-07', '2026-12-06')).toBe(-1);
    expect(dayGap('2026-12-31', '2027-01-02')).toBe(2);
    expect(dayGap('2028-02-28', '2028-03-01')).toBe(2);
    expect(dayGap('2027-02-28', '2027-03-01')).toBe(1);
  });

  it('are not thrown off by a DST change in any zone', () => {
    for (const tz of ['America/New_York', 'Europe/Madrid', 'Australia/Sydney']) {
      inZone(tz);
      expect(dayGap('2026-03-07', '2026-03-09')).toBe(2);
      expect(dayGap('2026-10-31', '2026-11-02')).toBe(2);
      expect(dayGap('2026-03-28', '2026-03-30')).toBe(2);
      expect(dayGap('2026-04-04', '2026-04-06')).toBe(2);
      expect(addDays('2026-03-08', -1)).toBe('2026-03-07');
      expect(addDays('2026-11-01', 1)).toBe('2026-11-02');
    }
  });

  it('addDays moves a day key, across months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
    expect(addDays('2026-12-07', 0)).toBe('2026-12-07');
  });
});

describe('todayXp', () => {
  it('is the XP of the local day, 0 if none', () => {
    const p = progress({ byDay: { '2026-12-06': 30, '2026-12-07': 12 } });
    expect(todayXp(p, at(2026, 12, 7, 9))).toBe(12);
    expect(todayXp(p, at(2026, 12, 8, 9))).toBe(0);
  });
});

describe('awardXp', () => {
  it('adds XP to the total and to the local day', () => {
    const start = progress({ byDay: { '2026-12-06': 30 } });
    const { progress: p } = awardXp(start, 4, at(2026, 12, 7, 10));
    expect(p.xp).toEqual({ total: 34, byDay: { '2026-12-06': 30, '2026-12-07': 4 } });
    expect(awardXp(p, 3, at(2026, 12, 7, 11)).progress.xp.byDay['2026-12-07']).toBe(7);
  });

  it('ignores negative and fractional amounts, and does not mutate', () => {
    const start = progress({});
    const copy = structuredClone(start);
    expect(awardXp(start, -5, at(2026, 12, 7)).progress.xp).toEqual({
      total: 0,
      byDay: { '2026-12-07': 0 },
    });
    expect(awardXp(start, 2.6, at(2026, 12, 7)).progress.xp.total).toBe(3);
    expect(start).toEqual(copy);
  });

  it('starts a streak when the goal is reached, once a day', () => {
    let r = awardXp(progress({ goal: 10 }), 9, at(2026, 12, 7, 8));
    expect(r.goalReached).toBe(false);
    expect(r.progress.streak).toEqual({ current: 0, longest: 0, lastActiveDay: '', freezes: 0 });
    r = awardXp(r.progress, 1, at(2026, 12, 7, 9));
    expect(r.goalReached).toBe(true);
    expect(r.progress.streak).toEqual({
      current: 1,
      longest: 1,
      lastActiveDay: '2026-12-07',
      freezes: 0,
    });
    r = awardXp(r.progress, 50, at(2026, 12, 7, 20));
    expect(r.goalReached).toBe(false);
    expect(r.progress.streak.current).toBe(1);
  });

  it('uses the chosen goal: 10, 20, 30 or 50', () => {
    for (const goal of [10, 20, 30, 50] as const) {
      expect(awardXp(progress({ goal }), goal - 1, at(2026, 12, 7)).goalReached).toBe(false);
      expect(awardXp(progress({ goal }), goal, at(2026, 12, 7)).goalReached).toBe(true);
    }
  });
});

describe('streak across days', () => {
  const activeOn = (day: string, current: number, freezes = 0, longest = current) =>
    progress({ streak: { current, longest, lastActiveDay: day, freezes }, goal: 10 });

  it('goes on when the goal is hit the next day', () => {
    const r = awardXp(activeOn('2026-12-06', 3), 10, at(2026, 12, 7));
    expect(r.progress.streak).toEqual({
      current: 4,
      longest: 4,
      lastActiveDay: '2026-12-07',
      freezes: 0,
    });
  });

  it('crossing midnight starts a new day: 23:59 and 00:01 are two days', () => {
    let r = awardXp(progress({ goal: 10 }), 10, at(2026, 12, 6, 23, 59));
    expect(r.progress.streak.lastActiveDay).toBe('2026-12-06');
    vi.advanceTimersByTime(2 * 60 * 1000);
    const now = new Date();
    expect(todayXp(r.progress, now)).toBe(0);
    expect(streakStatus(r.progress, now)).toEqual({ current: 1, activeToday: false });
    r = awardXp(r.progress, 10, now);
    expect(r.goalReached).toBe(true);
    expect(r.progress.streak.current).toBe(2);
    expect(r.progress.xp.byDay).toEqual({ '2026-12-06': 10, '2026-12-07': 10 });
  });

  it('missed 1 day without a freeze: the streak is lost and starts again at 1', () => {
    const start = activeOn('2026-12-05', 6, 0, 9);
    const settled = settleDay(start, at(2026, 12, 7));
    expect(settled.freezesUsed).toBe(0);
    expect(settled.streakLost).toBe(true);
    expect(settled.progress.streak).toMatchObject({ current: 0, longest: 9, freezes: 0 });
    const r = awardXp(start, 10, at(2026, 12, 7));
    expect(r.progress.streak).toEqual({
      current: 1,
      longest: 9,
      lastActiveDay: '2026-12-07',
      freezes: 0,
    });
  });

  it('missed 1 day with a freeze: the freeze is used and the streak goes on', () => {
    const start = activeOn('2026-12-05', 6, 1);
    const settled = settleDay(start, at(2026, 12, 7));
    expect(settled.freezesUsed).toBe(1);
    expect(settled.streakLost).toBe(false);
    expect(settled.progress.streak).toEqual({
      current: 6,
      longest: 6,
      lastActiveDay: '2026-12-06',
      freezes: 0,
    });
    expect(awardXp(start, 10, at(2026, 12, 7)).progress.streak).toEqual({
      current: 7,
      longest: 7,
      lastActiveDay: '2026-12-07',
      freezes: 1,
    });
  });

  it('missed 2 days with 2 freezes uses both; with 1 the streak is lost and the freeze kept', () => {
    const two = settleDay(activeOn('2026-12-04', 10, 2), at(2026, 12, 7));
    expect(two.freezesUsed).toBe(2);
    expect(two.progress.streak).toMatchObject({ current: 10, freezes: 0 });
    const one = settleDay(activeOn('2026-12-04', 10, 1), at(2026, 12, 7));
    expect(one.freezesUsed).toBe(0);
    expect(one.streakLost).toBe(true);
    expect(one.progress.streak).toMatchObject({ current: 0, longest: 10, freezes: 1 });
  });

  it('settling is idempotent and leaves a live streak alone', () => {
    const start = activeOn('2026-12-05', 6, 1);
    const once = settleDay(start, at(2026, 12, 7)).progress;
    const twice = settleDay(once, at(2026, 12, 7));
    expect(twice.progress).toEqual(once);
    expect(twice.freezesUsed).toBe(0);
    expect(twice.streakLost).toBe(false);
    for (const day of ['2026-12-06', '2026-12-07']) {
      const live = activeOn(day, 4, 1);
      live.hearts.lastRefillDay = '2026-12-07';
      // The same object: nothing to save.
      expect(settleDay(live, at(2026, 12, 7)).progress).toBe(live);
    }
  });

  it('settles the streak even when the hearts were already refilled today', () => {
    const refilled = (freezes: number) =>
      progress({
        streak: { current: 6, longest: 6, lastActiveDay: '2026-12-05', freezes },
        hearts: { current: 2, lastRefillDay: '2026-12-07' },
      });
    const covered = settleDay(refilled(1), at(2026, 12, 7));
    expect(covered.progress.streak).toEqual({
      current: 6,
      longest: 6,
      lastActiveDay: '2026-12-06',
      freezes: 0,
    });
    expect(covered.progress.hearts.current).toBe(2);
    const lost = settleDay(refilled(0), at(2026, 12, 7));
    expect(lost.progress.streak.current).toBe(0);
    expect(lost.streakLost).toBe(true);
  });

  it('a streak already at 0 keeps its banked freezes', () => {
    const p = progress({
      streak: { current: 0, longest: 12, lastActiveDay: '2026-12-01', freezes: 2 },
      hearts: { lastRefillDay: '2026-12-07' },
    });
    const r = settleDay(p, at(2026, 12, 7));
    expect(r).toEqual({ progress: p, freezesUsed: 0, streakLost: false });
    expect(r.progress).toBe(p);
    expect(awardXp(p, 20, at(2026, 12, 7)).progress.streak).toEqual({
      current: 1,
      longest: 12,
      lastActiveDay: '2026-12-07',
      freezes: 2,
    });
  });

  it('a streak with no active day is left alone', () => {
    const p = progress({
      streak: { current: 3, longest: 3, lastActiveDay: '', freezes: 1 },
      hearts: { lastRefillDay: '2026-12-07' },
    });
    expect(settleDay(p, at(2026, 12, 7)).progress).toBe(p);
  });

  it('a clock set back to an earlier day neither breaks nor extends the streak', () => {
    const start = activeOn('2026-12-09', 4, 1);
    start.hearts.lastRefillDay = '2026-12-09';
    expect(settleDay(start, at(2026, 12, 7)).progress).toEqual(start);
    const r = awardXp(start, 10, at(2026, 12, 7));
    expect(r.goalReached).toBe(false);
    expect(r.progress.streak).toEqual(start.streak);
  });

  it('a new user has nothing to settle', () => {
    const fresh = progress({ hearts: { lastRefillDay: '2026-12-07' } });
    const r = settleDay(fresh, at(2026, 12, 7));
    expect(r).toEqual({ progress: fresh, freezesUsed: 0, streakLost: false });
  });
});

describe('freezes', () => {
  it('earns 1 per 7-day streak, at most 2 banked', () => {
    let p = progress({ goal: 10 });
    const earned: number[] = [];
    for (let day = 1; day <= 28; day++) {
      const r = awardXp(p, 10, at(2026, 1, day));
      if (r.freezeEarned) earned.push(r.progress.streak.current);
      p = r.progress;
    }
    expect(earned).toEqual([7, 14]);
    expect(p.streak).toMatchObject({ current: 28, longest: 28, freezes: 2 });
  });

  it('a freeze used and earned back keeps the bank at 2 at most', () => {
    const p = progress({
      goal: 10,
      streak: { current: 13, longest: 13, lastActiveDay: '2026-12-05', freezes: 2 },
    });
    const r = awardXp(p, 10, at(2026, 12, 7));
    expect(r.progress.streak).toMatchObject({ current: 14, freezes: 2 });
    expect(r.freezeEarned).toBe(true);
  });
});

describe('milestones', () => {
  it('fires at 7, 30 and 100 days only', () => {
    const hits: number[] = [];
    let p = progress({ goal: 10 });
    for (let day = 0; day < 101; day++) {
      vi.setSystemTime(new Date(2026, 0, 1 + day, 12));
      const r = awardXp(p, 10, new Date());
      if (r.milestone !== null) hits.push(r.milestone);
      p = r.progress;
    }
    expect(hits).toEqual([7, 30, 100]);
    expect(p.streak.current).toBe(101);
  });

  it('is null when the goal was not reached', () => {
    const p = progress({
      goal: 10,
      streak: { current: 6, longest: 6, lastActiveDay: '2026-12-06', freezes: 0 },
    });
    const short = awardXp(p, 5, at(2026, 12, 7));
    expect(short.milestone).toBeNull();
    expect(short.freezeEarned).toBe(false);
    expect(awardXp(p, 10, at(2026, 12, 7)).milestone).toBe(7);
  });
});

describe('reachGoal', () => {
  it('extends the streak from XP already saved for today (a lesson finish)', () => {
    const p = progress({ goal: 20, byDay: { '2026-12-07': 25 } });
    const r = reachGoal(p, at(2026, 12, 7));
    expect(r.goalReached).toBe(true);
    expect(r.progress.streak.current).toBe(1);
    expect(r.progress.xp).toEqual(p.xp);
  });

  it('short of the goal, it still returns the settled streak', () => {
    const lost = progress({
      goal: 20,
      byDay: { '2026-12-07': 5 },
      streak: { current: 9, longest: 9, lastActiveDay: '2026-12-03', freezes: 1 },
    });
    const r = reachGoal(lost, at(2026, 12, 7));
    expect(r.goalReached).toBe(false);
    expect(r.freezeEarned).toBe(false);
    expect(r.progress.streak).toEqual({ ...lost.streak, current: 0 });
    expect(r.progress.xp).toEqual(lost.xp);
    const live = { ...lost, streak: { ...lost.streak, lastActiveDay: '2026-12-06' } };
    expect(reachGoal(live, at(2026, 12, 7)).progress).toBe(live);
  });

  it('a lowered goal counts at the next check', () => {
    const p = progress({ goal: 10, byDay: { '2026-12-07': 12 } });
    expect(reachGoal({ ...p, dailyGoalXp: 20 }, at(2026, 12, 7)).goalReached).toBe(false);
    expect(reachGoal(p, at(2026, 12, 7)).goalReached).toBe(true);
  });
});

describe('daily heart refill', () => {
  it('fills the hearts at the start of each local day, once', () => {
    const p = progress({ hearts: { current: 1, lastRefillDay: '2026-12-06' } });
    const r = settleDay(p, at(2026, 12, 7, 0, 1)).progress;
    expect(r.hearts).toEqual({ current: 5, max: 5, lastRefillDay: '2026-12-07' });
    const spent = { ...r, hearts: { ...r.hearts, current: 2 } };
    expect(settleDay(spent, at(2026, 12, 7, 23, 59)).progress.hearts.current).toBe(2);
  });

  it('fills on first use, and not on a clock set back', () => {
    expect(
      settleDay(progress({ hearts: { current: 3 } }), at(2026, 12, 7)).progress.hearts,
    ).toEqual({ current: 5, max: 5, lastRefillDay: '2026-12-07' });
    const ahead = progress({ hearts: { current: 2, lastRefillDay: '2026-12-09' } });
    expect(settleDay(ahead, at(2026, 12, 7)).progress.hearts).toEqual(ahead.hearts);
  });
});

describe('two time zones', () => {
  // 2026-12-07 03:30 UTC: still Dec 6 in Bogota (UTC-5), already Dec 7 in Tokyo (UTC+9).
  const instant = Date.UTC(2026, 11, 7, 3, 30);

  it('the same instant is a different day', () => {
    const p = progress({
      goal: 10,
      streak: { current: 2, longest: 2, lastActiveDay: '2026-12-06', freezes: 0 },
    });
    vi.setSystemTime(instant);

    inZone('America/Bogota');
    let r = awardXp(p, 10, new Date());
    expect(r.goalReached).toBe(false);
    expect(r.progress.xp.byDay).toEqual({ '2026-12-06': 10 });
    expect(streakStatus(p, new Date())).toEqual({ current: 2, activeToday: true });

    inZone('Asia/Tokyo');
    r = awardXp(p, 10, new Date());
    expect(r.goalReached).toBe(true);
    expect(r.progress.xp.byDay).toEqual({ '2026-12-07': 10 });
    expect(r.progress.streak.current).toBe(3);
    expect(streakStatus(p, new Date())).toEqual({ current: 2, activeToday: false });
  });

  it('the hearts refill at local midnight', () => {
    const p = progress({ hearts: { current: 0, lastRefillDay: '2026-12-06' } });
    vi.setSystemTime(instant);
    inZone('America/Bogota');
    expect(settleDay(p, new Date()).progress.hearts.current).toBe(0);
    inZone('Asia/Tokyo');
    expect(settleDay(p, new Date()).progress.hearts.current).toBe(5);
  });
});

describe('DST change', () => {
  beforeEach(() => inZone('America/New_York'));

  it('the 23-hour spring-forward day still counts as one day', () => {
    // 2026-03-08: clocks jump 02:00 -> 03:00.
    let r = awardXp(progress({ goal: 10 }), 10, at(2026, 3, 7, 23, 30));
    r = awardXp(r.progress, 10, at(2026, 3, 8, 23, 30));
    expect(r.progress.streak.current).toBe(2);
    r = awardXp(r.progress, 10, at(2026, 3, 9, 0, 15));
    expect(r.progress.streak.current).toBe(3);
  });

  it('a missed day is still missed across spring-forward (fewer than 48 hours apart)', () => {
    const p = progress({
      goal: 10,
      streak: { current: 5, longest: 5, lastActiveDay: '2026-03-07', freezes: 0 },
    });
    // From Mar 7 00:00 to Mar 9 00:30 is 47.5 hours, but Mar 8 had no practice.
    expect(settleDay(p, at(2026, 3, 9, 0, 30)).streakLost).toBe(true);
  });

  it('the 25-hour fall-back day is one day, not two', () => {
    // 2026-11-01: clocks fall back 02:00 -> 01:00.
    let r = awardXp(progress({ goal: 10 }), 10, at(2026, 10, 31, 0, 10));
    r = awardXp(r.progress, 10, at(2026, 11, 1, 23, 50));
    expect(r.progress.streak.current).toBe(2);
    expect(r.progress.xp.byDay).toEqual({ '2026-10-31': 10, '2026-11-01': 10 });
  });
});

describe('streakStatus', () => {
  it('shows the streak as it stands now, without saving anything', () => {
    const p = progress({
      streak: { current: 8, longest: 8, lastActiveDay: '2026-12-05', freezes: 1 },
    });
    const copy = structuredClone(p);
    expect(streakStatus(p, at(2026, 12, 7))).toEqual({ current: 8, activeToday: false });
    expect(streakStatus(p, at(2026, 12, 8))).toEqual({ current: 0, activeToday: false });
    expect(streakStatus(p, at(2026, 12, 5))).toEqual({ current: 8, activeToday: true });
    expect(p).toEqual(copy);
  });
});

describe('completesUnit', () => {
  const done = (...ids: string[]) =>
    Object.fromEntries(ids.map((id) => [id, { firstAt: 'x', bestAccuracy: 1, timesDone: 1 }]));
  const unit = ['a', 'b', 'c'];

  it("is true when the unit's last open lesson is finished", () => {
    expect(completesUnit(done('a', 'b'), 'c', unit)).toBe(true);
    expect(completesUnit(done('a', 'c'), 'b', unit)).toBe(true);
    expect(completesUnit({}, 'solo', ['solo'])).toBe(true);
  });

  it('is false with other lessons still open, on a replay, or for a lesson outside the unit', () => {
    expect(completesUnit(done('a'), 'c', unit)).toBe(false);
    expect(completesUnit({}, 'a', unit)).toBe(false);
    expect(completesUnit(done('a', 'b', 'c'), 'c', unit)).toBe(false);
    expect(completesUnit(done('a', 'b'), 'z', unit)).toBe(false);
    expect(completesUnit(done('a', 'b', 'c'), 'z', unit)).toBe(false);
    expect(completesUnit({}, 'a', [])).toBe(false);
  });
});
