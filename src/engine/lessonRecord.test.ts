import { describe, expect, it } from 'vitest';
import { defaultProgress, type SrsItem } from '../storage';
import {
  NO_MISTAKE_BONUS,
  lessonXp,
  localDay,
  newSrsItem,
  recordLesson,
  srsKind,
} from './lessonRecord';

// docs/PLAN.md F7.3 and section 5: what a finished lesson writes to progress, and the SRS items a
// lesson creates for the facts it asks about.

describe('lessonXp', () => {
  it('is the lesson XP plus 5 with no mistakes', () => {
    expect(NO_MISTAKE_BONUS).toBe(5);
    expect(lessonXp({ base: 10, mistakes: 0, replay: false })).toBe(15);
    expect(lessonXp({ base: 10, mistakes: 1, replay: false })).toBe(10);
    expect(lessonXp({ base: 20, mistakes: 3, replay: false })).toBe(20);
  });

  it('is half on a replay, rounded', () => {
    expect(lessonXp({ base: 10, mistakes: 2, replay: true })).toBe(5);
    expect(lessonXp({ base: 10, mistakes: 0, replay: true })).toBe(8);
    expect(lessonXp({ base: 11, mistakes: 1, replay: true })).toBe(6);
  });
});

describe('localDay', () => {
  it('is the local calendar day, zero padded', () => {
    expect(localDay(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(localDay(new Date(2026, 11, 31, 0, 0))).toBe('2026-12-31');
  });
});

describe('recordLesson', () => {
  const at = new Date(2026, 11, 6, 9, 30);
  const firstAt = at.toISOString();

  it('saves a first completion, the XP and the hearts', () => {
    const p = recordLesson(defaultProgress(), {
      lessonId: 'u1-l1',
      accuracy: 0.8,
      xp: 10,
      hearts: 3,
      at,
    });
    expect(p.completedLessons).toEqual({
      'u1-l1': { firstAt, bestAccuracy: 0.8, timesDone: 1 },
    });
    expect(p.xp).toEqual({ total: 10, byDay: { '2026-12-06': 10 } });
    expect(p.hearts).toEqual({ current: 3, max: 5, lastRefillDay: '' });
  });

  it('on a replay keeps the first date and the best accuracy, and adds the XP', () => {
    const before = recordLesson(defaultProgress(), {
      lessonId: 'u1-l1',
      accuracy: 0.8,
      xp: 10,
      hearts: 5,
      at,
    });
    const later = new Date(2026, 11, 7, 8, 0);
    let p = recordLesson(before, { lessonId: 'u1-l1', accuracy: 0.5, xp: 5, hearts: 4, at: later });
    expect(p.completedLessons['u1-l1']).toEqual({ firstAt, bestAccuracy: 0.8, timesDone: 2 });
    expect(p.xp).toEqual({ total: 15, byDay: { '2026-12-06': 10, '2026-12-07': 5 } });
    p = recordLesson(p, { lessonId: 'u1-l1', accuracy: 1, xp: 8, hearts: 4, at: later });
    expect(p.completedLessons['u1-l1']).toEqual({ firstAt, bestAccuracy: 1, timesDone: 3 });
    expect(p.xp.byDay['2026-12-07']).toBe(13);
    expect(p.xp.total).toBe(23);
  });

  it('leaves other lessons, the streak and the goal alone, and does not mutate', () => {
    const start = defaultProgress();
    start.completedLessons['other'] = { firstAt: 'x', bestAccuracy: 0.1, timesDone: 4 };
    const copy = structuredClone(start);
    const p = recordLesson(start, { lessonId: 'u1-l1', accuracy: 1, xp: 15, hearts: 5, at });
    expect(start).toEqual(copy);
    expect(p.completedLessons['other']).toEqual(copy.completedLessons['other']);
    expect(p.streak).toEqual(copy.streak);
    expect(p.dailyGoalXp).toBe(copy.dailyGoalXp);
    expect(p.updatedAt).toBe(copy.updatedAt);
  });

  it('clamps the hearts to 0..5', () => {
    const base = { lessonId: 'a', accuracy: 1, xp: 1, at };
    expect(recordLesson(defaultProgress(), { ...base, hearts: -1 }).hearts.current).toBe(0);
    expect(recordLesson(defaultProgress(), { ...base, hearts: 8 }).hearts.current).toBe(5);
  });
});

describe('srsKind', () => {
  it.each([
    ['note:standard:s6f5', 'note'],
    ['interval:M3', 'interval'],
    ['scaleDegree:G:major:5', 'scaleDegree'],
    ['key:G:IV', 'keyChord'],
    ['key:Em:iv', 'keyChord'],
    ['shape:power:E', 'shape'],
  ] as const)('%s is a %s item', (id, kind) => {
    expect(srsKind(id)).toBe(kind);
  });

  it.each(['', 'note', 'chord:Am', 'notes:standard:s6f5', 'keyChord:G:IV'])(
    '%j is no item kind',
    (id) => {
      expect(srsKind(id)).toBeNull();
    },
  );
});

describe('newSrsItem', () => {
  const now = new Date('2026-12-06T14:00:00.000Z');
  const iso = now.toISOString();

  it('creates a box 0 item due now the first time a tagged fact is answered', () => {
    const item = newSrsItem({ srsItemId: 'note:standard:s6f5' }, true, ['note'], new Set(), now);
    expect(item).toEqual<SrsItem>({
      id: 'note:standard:s6f5',
      kind: 'note',
      box: 0,
      due: iso,
      seen: 1,
      correct: 1,
      lastAt: iso,
      updatedAt: iso,
    });
  });

  it('counts a wrong first answer as seen, not correct', () => {
    const item = newSrsItem({ srsItemId: 'interval:M3' }, false, ['interval'], new Set(), now);
    expect(item).toMatchObject({ kind: 'interval', seen: 1, correct: 0 });
  });

  it('creates nothing for a kind the lesson does not tag', () => {
    expect(newSrsItem({ srsItemId: 'interval:M3' }, true, ['note'], new Set(), now)).toBeNull();
  });

  it('creates nothing for an item that already exists', () => {
    const known = new Set(['note:standard:s6f5']);
    expect(newSrsItem({ srsItemId: 'note:standard:s6f5' }, true, ['note'], known, now)).toBeNull();
  });

  it('creates nothing for a question with no fact, or an unknown kind', () => {
    expect(newSrsItem({}, true, ['note'], new Set(), now)).toBeNull();
    expect(newSrsItem({ srsItemId: 'chord:Am' }, true, ['note'], new Set(), now)).toBeNull();
  });
});
