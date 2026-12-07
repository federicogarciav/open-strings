import { describe, expect, it } from 'vitest';
import { lessonState, type LessonState, type PathContent } from './unlock';

// docs/PLAN.md F9.1 and section 5: lessons unlock strictly in order, a unit's checkpoint opens the
// next unit, and a completed lesson can be replayed for half XP.

type UnitSpec = { id: string; lessons: string[]; checkpoint?: string };

function content(units: UnitSpec[], xp: Record<string, number> = {}): PathContent {
  return {
    units: units.map((u) => ({
      id: u.id,
      lessonIds: u.lessons,
      checkpointLessonId: u.checkpoint ?? u.lessons[u.lessons.length - 1] ?? `${u.id}-checkpoint`,
    })),
    lessonSummary: (id) =>
      units.some((u) => u.lessons.includes(id)) ? { xp: xp[id] ?? 10 } : undefined,
  };
}

function done(...ids: string[]) {
  return {
    completedLessons: Object.fromEntries(
      ids.map((id) => [id, { firstAt: '2026-12-01T10:00:00.000Z', bestAccuracy: 1, timesDone: 1 }]),
    ),
  };
}

const states = (path: ReturnType<typeof lessonState>): Record<string, LessonState> =>
  Object.fromEntries(path.lessons.map((l) => [l.id, l.state]));

const TWO_UNITS = content([
  { id: 'u1', lessons: ['a1', 'a2', 'a3'] },
  { id: 'u2', lessons: ['b1', 'b2'] },
]);

describe('lessonState', () => {
  it('gives a fresh user the first lesson and locks the rest', () => {
    const path = lessonState(done(), TWO_UNITS);
    expect(states(path)).toEqual({
      a1: 'current',
      a2: 'locked',
      a3: 'locked',
      b1: 'locked',
      b2: 'locked',
    });
    expect(path.current?.id).toBe('a1');
    expect(path.done).toBe(false);
  });

  it('lists lessons in path order with their unit', () => {
    const path = lessonState(done(), TWO_UNITS);
    expect(path.lessons.map((l) => [l.unitId, l.id])).toEqual([
      ['u1', 'a1'],
      ['u1', 'a2'],
      ['u1', 'a3'],
      ['u2', 'b1'],
      ['u2', 'b2'],
    ]);
  });

  it('moves current to the next lesson mid-unit', () => {
    const path = lessonState(done('a1'), TWO_UNITS);
    expect(states(path)).toEqual({
      a1: 'completed',
      a2: 'current',
      a3: 'locked',
      b1: 'locked',
      b2: 'locked',
    });
    expect(path.current).toMatchObject({ id: 'a2', unitId: 'u1' });
  });

  it('opens the next unit once the checkpoint is done', () => {
    const path = lessonState(done('a1', 'a2', 'a3'), TWO_UNITS);
    expect(states(path)).toEqual({
      a1: 'completed',
      a2: 'completed',
      a3: 'completed',
      b1: 'current',
      b2: 'locked',
    });
  });

  it('keeps the next unit shut until its checkpoint is done', () => {
    // The checkpoint sits before the last lesson here, so only the checkpoint can open unit 2.
    const units = content([
      { id: 'u1', lessons: ['a1', 'cp', 'a3'], checkpoint: 'cp' },
      { id: 'u2', lessons: ['b1'] },
    ]);
    // Everything but the checkpoint was done (a3 came from an older version of the unit).
    expect(states(lessonState(done('a1', 'a3'), units))).toEqual({
      a1: 'completed',
      cp: 'current',
      a3: 'completed',
      b1: 'locked',
    });
    // Checkpoint done, a3 not: a3 is next in line, and unit 2 still waits for it (strict order).
    expect(states(lessonState(done('a1', 'cp'), units))).toEqual({
      a1: 'completed',
      cp: 'completed',
      a3: 'current',
      b1: 'locked',
    });
    expect(states(lessonState(done('a1', 'cp', 'a3'), units)).b1).toBe('current');
  });

  it('gates on the unit before, not on any earlier unit', () => {
    const units = content([
      { id: 'u1', lessons: ['a1'] },
      { id: 'u2', lessons: ['b1'] },
      { id: 'u3', lessons: ['c1'] },
    ]);
    expect(states(lessonState(done('a1'), units))).toEqual({
      a1: 'completed',
      b1: 'current',
      c1: 'locked',
    });
    expect(states(lessonState(done('b1'), units))).toEqual({
      a1: 'current',
      b1: 'completed',
      c1: 'available',
    });
  });

  it('skips a unit with no lessons yet', () => {
    const units = content([
      { id: 'u1', lessons: ['a1'] },
      { id: 'u2', lessons: [] },
      { id: 'u3', lessons: ['c1'] },
    ]);
    expect(states(lessonState(done(), units))).toEqual({ a1: 'current', c1: 'locked' });
    expect(states(lessonState(done('a1'), units))).toEqual({ a1: 'completed', c1: 'current' });
  });

  it("falls back to a unit's last lesson when its checkpoint id isn't one of its lessons", () => {
    const units = content([
      { id: 'u1', lessons: ['a1', 'a2'], checkpoint: 'missing' },
      { id: 'u2', lessons: ['b1'] },
    ]);
    expect(states(lessonState(done('a1'), units)).b1).toBe('locked');
    expect(states(lessonState(done('a1', 'a2'), units)).b1).toBe('current');
  });

  describe('new content added after completion', () => {
    it('makes a lesson appended to a finished unit current', () => {
      const before = content([{ id: 'u1', lessons: ['a1', 'a2'] }]);
      expect(lessonState(done('a1', 'a2'), before).done).toBe(true);

      const after = content([{ id: 'u1', lessons: ['a1', 'a2', 'a3'], checkpoint: 'a2' }]);
      const path = lessonState(done('a1', 'a2'), after);
      expect(states(path)).toEqual({ a1: 'completed', a2: 'completed', a3: 'current' });
      expect(path.done).toBe(false);
    });

    it('makes a lesson inserted mid-unit current and keeps later ones completed', () => {
      const after = content([{ id: 'u1', lessons: ['a1', 'new', 'a2', 'a3'] }]);
      expect(states(lessonState(done('a1', 'a2', 'a3'), after))).toEqual({
        a1: 'completed',
        new: 'current',
        a2: 'completed',
        a3: 'completed',
      });
    });

    it('leaves the lesson after a completed one available, not current', () => {
      const after = content([{ id: 'u1', lessons: ['a1', 'new', 'a2', 'a3', 'a4'] }]);
      expect(states(lessonState(done('a1', 'a2'), after))).toEqual({
        a1: 'completed',
        new: 'current',
        a2: 'completed',
        a3: 'available',
        a4: 'locked',
      });
    });

    it('opens a new unit after a finished one', () => {
      const after = content([
        { id: 'u1', lessons: ['a1', 'a2'] },
        { id: 'u2', lessons: ['b1', 'b2'] },
      ]);
      expect(states(lessonState(done('a1', 'a2'), after))).toEqual({
        a1: 'completed',
        a2: 'completed',
        b1: 'current',
        b2: 'locked',
      });
    });

    it('keeps the next unit going when a checkpoint is added to a unit already passed', () => {
      const after = content([
        { id: 'u1', lessons: ['a1', 'cp'] },
        { id: 'u2', lessons: ['b1', 'b2', 'b3'] },
      ]);
      expect(states(lessonState(done('a1', 'b1'), after))).toEqual({
        a1: 'completed',
        cp: 'current',
        b1: 'completed',
        b2: 'available',
        b3: 'locked',
      });
    });

    it('ignores completions for lessons the content no longer has', () => {
      const path = lessonState(done('gone', 'a1'), TWO_UNITS);
      expect(path.lessons.map((l) => l.id)).not.toContain('gone');
      expect(path.current?.id).toBe('a2');
    });
  });

  it('has no current lesson once everything is done', () => {
    const path = lessonState(done('a1', 'a2', 'a3', 'b1', 'b2'), TWO_UNITS);
    expect(path.current).toBeNull();
    expect(path.done).toBe(true);
    expect(path.lessons.every((l) => l.state === 'completed')).toBe(true);
  });

  it('is done with no current lesson when there is no content', () => {
    const path = lessonState(done(), content([]));
    expect(path).toEqual({ lessons: [], current: null, done: true });
  });

  describe('XP on offer', () => {
    const units = content([{ id: 'u1', lessons: ['a1', 'a2', 'a3'] }], { a1: 10, a2: 20, a3: 7 });

    it('pays the full lesson XP plus the no-mistake bonus the first time', () => {
      const path = lessonState(done(), units);
      expect(path.lessons.map((l) => [l.id, l.replay, l.xp])).toEqual([
        ['a1', false, 15],
        ['a2', false, 25],
        ['a3', false, 12],
      ]);
    });

    it('pays half on a replay', () => {
      const path = lessonState(done('a1', 'a2'), units);
      expect(path.lessons.map((l) => [l.id, l.replay, l.xp])).toEqual([
        ['a1', true, 8],
        ['a2', true, 13],
        ['a3', false, 12],
      ]);
    });

    it('offers nothing for a lesson with no summary', () => {
      const bare: PathContent = {
        units: [{ id: 'u1', lessonIds: ['x'], checkpointLessonId: 'x' }],
        lessonSummary: () => undefined,
      };
      expect(lessonState(done(), bare).lessons[0]).toMatchObject({ id: 'x', xp: 0 });
    });
  });
});
