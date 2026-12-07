import { describe, expect, it } from 'vitest';
import { UNIT_COLORS, type ContentRegistry } from '../../content';
import { learnPath, nextUpMessage, unitColor } from './path';

// docs/PLAN.md F9.2: what the Learn path draws, built on lessonState (F9.1).

type Content = Pick<ContentRegistry, 'units' | 'lessonSummary'>;

function content(units: { id: string; title: string; lessons: string[] }[]): Content {
  const titles = new Map(units.flatMap((u) => u.lessons.map((id) => [id, `Title ${id}`])));
  return {
    units: units.map((u, i) => ({
      id: u.id,
      order: i + 1,
      title: u.title,
      summary: `About ${u.title}`,
      color: 'cherry',
      checkpointLessonId: u.lessons[u.lessons.length - 1] ?? 'none',
      lessonIds: u.lessons,
    })),
    lessonSummary: (id) => {
      const title = titles.get(id);
      return title === undefined
        ? undefined
        : { id, unit: 'u', order: 1, title, goals: ['g'], xp: 10 };
    },
  };
}

const TWO_UNITS = content([
  { id: 'ua', title: 'Unit A', lessons: ['a1', 'a2', 'a3'] },
  { id: 'ub', title: 'Unit B', lessons: ['b1', 'b2'] },
]);

const done = (...ids: string[]) => ({
  completedLessons: Object.fromEntries(
    ids.map((id) => [id, { firstAt: '2026-12-01T10:00:00.000Z', bestAccuracy: 1, timesDone: 1 }]),
  ),
});

describe('learnPath', () => {
  it('fresh user: the first lesson is current, the rest locked, nothing done', () => {
    const path = learnPath(done(), TWO_UNITS);
    expect(path.units.map((u) => [u.id, u.done, u.total])).toEqual([
      ['ua', 0, 3],
      ['ub', 0, 2],
    ]);
    expect(path.units.flatMap((u) => u.lessons.map((l) => l.state))).toEqual([
      'current',
      'locked',
      'locked',
      'locked',
      'locked',
    ]);
    expect(path.current?.id).toBe('a1');
    expect(path.done).toBe(false);
  });

  it('numbers lessons unit.lesson and carries titles, colors and summaries', () => {
    const path = learnPath(done(), TWO_UNITS);
    const [a, b] = path.units;
    expect(a!.lessons.map((l) => l.number)).toEqual(['1.1', '1.2', '1.3']);
    expect(b!.lessons.map((l) => l.number)).toEqual(['2.1', '2.2']);
    expect(b!.lessons[1]!.title).toBe('Title b2');
    expect(a).toMatchObject({
      number: 1,
      title: 'Unit A',
      summary: 'About Unit A',
      color: 'var(--degree-root)',
    });
  });

  it('mid-unit: counts what is done per unit and moves current along', () => {
    const path = learnPath(done('a1', 'a2'), TWO_UNITS);
    expect(path.units.map((u) => u.done)).toEqual([2, 0]);
    expect(path.current?.id).toBe('a3');
    expect(path.current?.number).toBe('1.3');
    expect(path.units[0]!.lessons.map((l) => l.state)).toEqual([
      'completed',
      'completed',
      'current',
    ]);
  });

  it('keeps the replay flag and the half XP a replay pays (10 base + 5 for no mistakes)', () => {
    const path = learnPath(done('a1'), TWO_UNITS);
    const [first, second] = path.units[0]!.lessons;
    expect(first).toMatchObject({ replay: true, xp: 8 });
    expect(second).toMatchObject({ replay: false, xp: 15 });
  });

  it('everything done: no current lesson', () => {
    const path = learnPath(done('a1', 'a2', 'a3', 'b1', 'b2'), TWO_UNITS);
    expect(path.current).toBeNull();
    expect(path.done).toBe(true);
    expect(path.units.map((u) => u.done)).toEqual([3, 2]);
  });

  it('a unit with no lessons yet still gets a header with nothing to count', () => {
    const path = learnPath(
      done(),
      content([
        { id: 'ua', title: 'Unit A', lessons: ['a1'] },
        { id: 'ub', title: 'Unit B', lessons: [] },
      ]),
    );
    expect(path.units[1]).toMatchObject({ id: 'ub', done: 0, total: 0, lessons: [] });
  });

  it('a lesson whose summary is missing shows its id as the title', () => {
    const base = content([{ id: 'ua', title: 'Unit A', lessons: ['a1'] }]);
    const path = learnPath(done(), { ...base, lessonSummary: () => undefined });
    expect(path.units[0]!.lessons[0]!.title).toBe('a1');
  });
});

describe('unitColor', () => {
  it('maps every unit color name to a token', () => {
    expect(Object.fromEntries(UNIT_COLORS.map((c) => [c, unitColor(c)]))).toEqual({
      cherry: 'var(--degree-root)',
      mustard: 'var(--degree-third)',
      pelhamBlue: 'var(--degree-fifth)',
      invernessGreen: 'var(--degree-seventh)',
      nickel: 'var(--degree-other)',
      seafoam: 'var(--degree-blue)',
      gold: 'var(--gold)',
    });
  });
});

describe('nextUpMessage', () => {
  it('names the lesson to finish, wherever the locked one is', () => {
    const path = learnPath(done('a1'), TWO_UNITS);
    expect(nextUpMessage(path)).toBe('Lessons open in order. Next up: 1.2 Title a2.');
  });

  it('says so when there is nothing left to do', () => {
    const path = learnPath(done('a1', 'a2', 'a3', 'b1', 'b2'), TWO_UNITS);
    expect(nextUpMessage(path)).toBe('Every lesson is done.');
  });
});
