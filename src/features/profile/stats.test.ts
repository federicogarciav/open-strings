import { describe, expect, it } from 'vitest';
import { attemptSchema, defaultProgress, progressSchema } from '../../storage';
import { FIXTURE_EXPECTED, FIXTURE_NOW, fixtureAttempts, fixtureProgress } from './stats.fixture';
import { QUESTION_TYPE_LABELS, profileStats } from './stats';

// docs/PLAN.md F10.3: the Profile numbers, derived from progress and the attempt log.

describe('the fixture', () => {
  it('is valid saved data', () => {
    expect(progressSchema.safeParse(fixtureProgress).success).toBe(true);
    expect(fixtureAttempts.every((a) => attemptSchema.safeParse(a).success)).toBe(true);
  });
});

describe('profileStats on the seeded fixture', () => {
  const stats = profileStats(fixtureProgress, fixtureAttempts, FIXTURE_NOW);

  it('streak, longest and lessons done', () => {
    expect(stats.streak).toBe(FIXTURE_EXPECTED.streak);
    expect(stats.activeToday).toBe(true);
    expect(stats.longest).toBe(FIXTURE_EXPECTED.longest);
    expect(stats.lessonsDone).toBe(FIXTURE_EXPECTED.lessonsDone);
  });

  it('30 days of XP, oldest first, ending today, with the days off at 0', () => {
    expect(stats.xpByDay).toHaveLength(30);
    expect(stats.xpByDay[0]).toEqual({ day: '2026-11-08', xp: 5 });
    expect(stats.xpByDay[29]).toEqual({ day: '2026-12-07', xp: 12 });
    expect(stats.xpByDay.find((d) => d.day === '2026-12-01')).toEqual({
      day: '2026-12-01',
      xp: 20,
    });
    expect(stats.xpByDay.find((d) => d.day === '2026-12-02')).toEqual({ day: '2026-12-02', xp: 0 });
    expect(stats.xpByDay.map((d) => d.day)).toContain('2026-11-30');
    expect(stats.xpLast30Days).toBe(FIXTURE_EXPECTED.xpLast30Days);
    expect(stats.xpBestDay).toBe(25);
  });

  it('accuracy by question type from the attempt log, in the question type order', () => {
    expect(stats.accuracy).toEqual(FIXTURE_EXPECTED.accuracy);
  });
});

describe('profileStats', () => {
  it('a new user: zeros, an empty month and no accuracy rows', () => {
    const s = profileStats(defaultProgress(), [], FIXTURE_NOW);
    expect(s).toMatchObject({
      streak: 0,
      activeToday: false,
      longest: 0,
      lessonsDone: 0,
      xpLast30Days: 0,
      xpBestDay: 0,
      accuracy: [],
    });
    expect(s.xpByDay.every((d) => d.xp === 0)).toBe(true);
  });

  it('a streak that ran past its freezes shows as 0, longest stays', () => {
    const p = {
      ...fixtureProgress,
      streak: { current: 4, longest: 9, lastActiveDay: '2026-12-03', freezes: 1 },
    };
    const s = profileStats(p, [], FIXTURE_NOW);
    expect(s.streak).toBe(0);
    expect(s.longest).toBe(9);
  });

  it('the 30 days cross months and years', () => {
    const s = profileStats(defaultProgress(), [], new Date(2027, 0, 10, 9));
    expect(s.xpByDay[0]!.day).toBe('2026-12-12');
    expect(s.xpByDay[29]!.day).toBe('2027-01-10');
  });

  it('every question type has a label', () => {
    expect(Object.keys(QUESTION_TYPE_LABELS).sort()).toEqual(
      [
        'buildInterval',
        'completeScale',
        'findNote',
        'keyQuestion',
        'multipleChoice',
        'nameInterval',
        'nameNote',
        'placeShape',
        'spellChord',
        'spellScale',
      ].sort(),
    );
    expect(Object.values(QUESTION_TYPE_LABELS).every((l) => l.length > 0)).toBe(true);
  });
});
