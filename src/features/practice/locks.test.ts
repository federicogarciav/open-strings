import { describe, expect, it } from 'vitest';
import { contentRegistry } from '../../content';
import type { Progress } from '../../storage';
import { completedLessonNumbers, drillLocks } from './locks';

const done = (...ids: string[]): Pick<Progress, 'completedLessons'> => ({
  completedLessons: Object.fromEntries(
    ids.map((id) => [id, { firstAt: '2026-12-01T10:00:00.000Z', bestAccuracy: 1, timesDone: 1 }]),
  ),
});

// A small path: unit 1 with three lessons, unit 2 with two.
const content = {
  units: [
    { id: 'u1', checkpointLessonId: 'u1-c', lessonIds: ['u1-a', 'u1-b', 'u1-c'] },
    { id: 'u2', checkpointLessonId: 'u2-c', lessonIds: ['u2-a', 'u2-c'] },
  ],
  lessonSummary: (id: string) => ({ xp: 10, title: id }),
} as unknown as Parameters<typeof completedLessonNumbers>[1];

describe('completedLessonNumbers', () => {
  it('is empty for a new user', () => {
    expect(completedLessonNumbers(done(), content)).toEqual(new Set());
  });

  it('gives the Learn path number of each lesson done', () => {
    expect(completedLessonNumbers(done('u1-a', 'u1-c', 'u2-a'), content)).toEqual(
      new Set(['1.1', '1.3', '2.1']),
    );
  });

  it('skips lessons no longer on the path', () => {
    expect(completedLessonNumbers(done('u1-b', 'gone'), content)).toEqual(new Set(['1.2']));
  });
});

describe('drillLocks with the real content', () => {
  it('locks every drill for a new user', () => {
    for (const { open, highest } of drillLocks(done(), contentRegistry)) {
      expect(open).toBe(0);
      expect(highest).toBeNull();
    }
  });

  it('opens find-note and name-note level 1 once lesson 1.5 is done', () => {
    const unit1 = contentRegistry.units[0]!.lessonIds;
    const locks = drillLocks(done(...unit1.slice(0, 5)), contentRegistry);
    const byId = Object.fromEntries(locks.map((l) => [l.drill.id, l]));
    expect(byId.findNote!.levels.map((l) => l.unlocked)).toEqual([
      true,
      false,
      false,
      false,
      false,
    ]);
    expect(byId.findNote!.highest).toBe(1);
    expect(byId.nameNote!.open).toBe(1);
    expect(byId.intervals!.open).toBe(0);
  });

  it('keeps level 1 locked until 1.5 itself is done', () => {
    const unit1 = contentRegistry.units[0]!.lessonIds;
    const locks = drillLocks(done(...unit1.slice(0, 4)), contentRegistry);
    expect(locks.every((l) => l.open === 0)).toBe(true);
  });
});
