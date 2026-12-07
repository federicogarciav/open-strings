import { fc, test } from '@fast-check/vitest';
import { expect } from 'vitest';
import { lessonState, type PathContent } from './unlock';

// docs/PLAN.md F9.1: whatever the content and whatever has been completed (including lessons added
// or moved after the fact), the path has exactly one current lesson unless everything is done.

/** Units of 0 to 6 lessons each; the checkpoint is any lesson of the unit, usually the last. */
const contentArb = fc
  .array(
    fc.record({
      size: fc.integer({ min: 0, max: 6 }),
      checkpoint: fc.oneof(fc.constant(-1), fc.nat({ max: 7 })),
    }),
    { maxLength: 6 },
  )
  .map((specs): PathContent => {
    const units = specs.map((spec, u) => {
      const lessonIds = Array.from({ length: spec.size }, (_, l) => `u${u}-l${l}`);
      const at = spec.checkpoint === -1 ? spec.size - 1 : spec.checkpoint;
      return { id: `u${u}`, lessonIds, checkpointLessonId: lessonIds[at] ?? `u${u}-none` };
    });
    return { units, lessonSummary: () => ({ xp: 10 }) };
  });

const allIds = (c: PathContent) => c.units.flatMap((u) => u.lessonIds);

/** Any subset of the lessons completed, plus some ids the content doesn't have. */
const scenario = contentArb.chain((c) =>
  fc.record({
    content: fc.constant(c),
    completed: fc.subarray([...allIds(c), 'gone-1', 'gone-2']),
  }),
);

const progressOf = (ids: string[]) => ({
  completedLessons: Object.fromEntries(
    ids.map((id) => [id, { firstAt: '2026-12-01T10:00:00.000Z', bestAccuracy: 1, timesDone: 1 }]),
  ),
});

test.prop([scenario])('exactly one current lesson unless everything is done', (s) => {
  const path = lessonState(progressOf(s.completed), s.content);
  const current = path.lessons.filter((l) => l.state === 'current');
  const everythingDone = allIds(s.content).every((id) => s.completed.includes(id));

  expect(path.done).toBe(everythingDone);
  expect(current).toHaveLength(everythingDone ? 0 : 1);
  expect(path.current).toEqual(current[0] ?? null);
});

test.prop([scenario])('current is the first lesson not yet completed', (s) => {
  const path = lessonState(progressOf(s.completed), s.content);
  const first = allIds(s.content).find((id) => !s.completed.includes(id));
  expect(path.current?.id).toBe(first);
});

test.prop([scenario])('a lesson is completed exactly when progress says so', (s) => {
  const path = lessonState(progressOf(s.completed), s.content);
  expect(path.lessons.map((l) => l.id)).toEqual(allIds(s.content));
  for (const l of path.lessons) {
    expect(l.state === 'completed').toBe(s.completed.includes(l.id));
  }
});

// Playing the path the normal way completes lessons from the start, in order. Then nothing is ever
// merely available: the only open lesson is the current one.
test.prop([contentArb.chain((c) => fc.tuple(fc.constant(c), fc.nat({ max: allIds(c).length })))])(
  'played in order, every lesson after current is locked',
  ([c, n]) => {
    const path = lessonState(progressOf(allIds(c).slice(0, n)), c);
    expect(path.lessons.map((l) => l.state)).toEqual(
      allIds(c).map((_, i) => (i < n ? 'completed' : i === n ? 'current' : 'locked')),
    );
  },
);
