import { Fragment, createElement, type ComponentType, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { cardsFromContent, type MdxContent } from './cards';
import { createRegistry, type LessonEntry, type UnitEntry } from './registry';

// docs/PLAN.md F8.1: the content registry. Units and lesson summaries are known up front; a
// lesson's quiz and cards load on demand, one chunk per unit.

type Components = Record<string, ComponentType<Record<string, unknown>>>;

/** Stands in for a compiled MDX file: what @mdx-js/rollup's default export returns. */
function fakeMdx(...children: (string | { card: string; text: string })[]): MdxContent {
  return ({ components }) => {
    const { Card } = components as Components;
    return createElement(
      Fragment,
      null,
      ...children.map((c, i) =>
        typeof c === 'string'
          ? c
          : createElement(Card!, { key: i, title: c.card, children: c.text as ReactNode }),
      ),
    );
  };
}

const unit = (id: string, order: number, checkpointLessonId: string): UnitEntry => ({
  path: `/content/units/0${order}-${id}/unit.yaml`,
  data: {
    id,
    order,
    title: `Unit ${order}`,
    summary: 'A unit.',
    color: 'gold',
    checkpointLessonId,
  },
});

const quiz = [
  {
    type: 'generated',
    generator: 'nameNote',
    params: { strings: [6], frets: [0, 5], naturalsOnly: true },
    count: 2,
  },
];

function lesson(
  id: string,
  unitId: string,
  order: number,
  extra: Record<string, unknown> = {},
): LessonEntry & { load: ReturnType<typeof vi.fn> } {
  const summary = { id, unit: unitId, order, title: `Lesson ${id}`, goals: ['Learn it'], xp: 10 };
  return {
    path: `/content/units/${unitId}/${order}.mdx`,
    summary,
    load: vi.fn(async () => ({
      meta: { ...summary, srsTags: ['note'], quiz, ...extra },
      Content: fakeMdx('\n', { card: 'First', text: 'One.' }, '\n', {
        card: 'Second',
        text: 'Two.',
      }),
    })),
  };
}

describe('createRegistry', () => {
  it('lists units in order with their lessons in order', () => {
    const r = createRegistry({
      units: [unit('u2', 2, 'b2'), unit('u1', 1, 'a2')],
      lessons: [
        lesson('b1', 'u2', 1),
        lesson('a2', 'u1', 2),
        lesson('a1', 'u1', 1),
        lesson('b2', 'u2', 2),
      ],
    });
    expect(r.units.map((u) => [u.id, u.lessonIds])).toEqual([
      ['u1', ['a1', 'a2']],
      ['u2', ['b1', 'b2']],
    ]);
    expect(r.units[0]).toMatchObject({ title: 'Unit 1', color: 'gold', checkpointLessonId: 'a2' });
    expect(r.lessonSummary('a2')).toMatchObject({ title: 'Lesson a2', unit: 'u1', order: 2 });
    expect(r.lessonSummary('nope')).toBeUndefined();
  });

  it('loads nothing until a lesson is opened', () => {
    const a = lesson('a1', 'u1', 1);
    createRegistry({ units: [unit('u1', 1, 'a1')], lessons: [a] });
    expect(a.load).not.toHaveBeenCalled();
  });

  it('loads a lesson with its quiz and cards', async () => {
    const a = lesson('a1', 'u1', 1, { tuning: 'facgce' });
    const r = createRegistry({ units: [unit('u1', 1, 'a1')], lessons: [a] });
    const loaded = await r.loadLesson('a1');
    expect(loaded).toMatchObject({
      id: 'a1',
      unitId: 'u1',
      order: 1,
      title: 'Lesson a1',
      goals: ['Learn it'],
      xp: 10,
      srsTags: ['note'],
      quiz,
      tuning: 'facgce',
    });
    expect(loaded?.cards.map((c) => c.title)).toEqual(['First', 'Second']);
    // Opened twice, loaded once.
    expect(await r.loadLesson('a1')).toBe(loaded);
    expect(a.load).toHaveBeenCalledTimes(1);
  });

  it('gives undefined for an unknown lesson, even one named like an Object property', async () => {
    const r = createRegistry({ units: [], lessons: [lesson('a1', 'u1', 1)] });
    expect(await r.loadLesson('nope')).toBeUndefined();
    expect(await r.loadLesson('toString')).toBeUndefined();
    expect(r.lessonSummary('constructor')).toBeUndefined();
  });

  it('tries a failed load again, then keeps the lesson', async () => {
    const a = lesson('a1', 'u1', 1);
    const ok = a.load.getMockImplementation()!;
    a.load.mockRejectedValueOnce(new Error('offline'));
    const r = createRegistry({ units: [unit('u1', 1, 'a1')], lessons: [a] });
    await expect(r.loadLesson('a1')).rejects.toThrow('offline');
    a.load.mockImplementation(ok);
    expect((await r.loadLesson('a1'))?.id).toBe('a1');
    expect((await r.loadLesson('a1'))?.id).toBe('a1');
    expect(a.load).toHaveBeenCalledTimes(2);
  });

  it('rejects a lesson whose frontmatter is bad', async () => {
    const a = lesson('a1', 'u1', 1, { xp: 'lots' });
    const r = createRegistry({ units: [], lessons: [a] });
    await expect(r.loadLesson('a1')).rejects.toThrow(/xp/);
  });

  it('rejects a bad unit.yaml or lesson summary up front, naming the file', () => {
    const bad = { ...unit('u1', 1, 'a1'), data: { id: 'u1' } };
    expect(() => createRegistry({ units: [bad], lessons: [] })).toThrow(/unit\.yaml/);
    const noTitle = { ...lesson('a1', 'u1', 1), summary: { id: 'a1' } };
    expect(() => createRegistry({ units: [], lessons: [noTitle] })).toThrow(/1\.mdx/);
  });

  it('rejects two lessons with the same id', () => {
    expect(() =>
      createRegistry({ units: [], lessons: [lesson('a1', 'u1', 1), lesson('a1', 'u1', 2)] }),
    ).toThrow(/a1/);
  });
});

describe('cardsFromContent', () => {
  it('turns each <Card> into a card with its title and body', () => {
    const cards = cardsFromContent(
      fakeMdx('\n', { card: 'Seven letters', text: 'A to G.' }, '\n\n', {
        card: 'Gaps',
        text: 'E-F.',
      }),
    );
    expect(cards.map((c) => c.title)).toEqual(['Seven letters', 'Gaps']);
    expect(typeof cards[0]!.Body).toBe('function');
  });

  it('throws when the body has no cards', () => {
    expect(() => cardsFromContent(fakeMdx('\n'))).toThrow(/no cards/i);
  });

  it('throws on text outside a card, which would never be shown', () => {
    expect(() => cardsFromContent(fakeMdx({ card: 'One', text: 'x' }, 'Stray sentence.'))).toThrow(
      /outside a <Card>/,
    );
  });
});
