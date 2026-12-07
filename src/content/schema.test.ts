import { describe, expect, it } from 'vitest';
import { splitFrontmatter } from './build/frontmatter';
import { lessonSchema, lessonSummarySchema, unitSchema } from './schema';

// docs/PLAN.md F8.1: the schema accepts the section 8 example and rejects bad lessons and units.

/** The section 8 example, word for word. */
const SECTION_8_EXAMPLE = `---
id: u2-l2-octave-shapes
unit: u2
order: 2
title: Octave shapes
goals:
  - Find any note's octave two strings up
  - Know the B-string shift
xp: 10
srsTags: [note]
quiz:
  - type: generated
    generator: findOctave
    params: { strings: [6, 5, 4], frets: [0, 10], naturalsOnly: true }
    count: 4
  - type: generated
    generator: nameNote
    params: { strings: [4, 3], frets: [0, 12], naturalsOnly: true }
    count: 3
  - type: static
    question:
      kind: multipleChoice
      prompt: Why does the octave shape shift on the B string?
      options: [The B string is tuned a 3rd above G, not a 4th, Frets get smaller, It doesn't]
      answer: 0
---

<Card title="Same note, higher">
<Fretboard fretRange={[0,7]} markers={[{string:6,fret:3,degree:1},{string:4,fret:5,degree:1}]} />
Two strings up, two frets right. Same note, one octave higher.
<PlayButton notes={["G2","G3"]} />
</Card>

<Card title="The B-string shift">
<Fretboard fretRange={[0,9]} markers={[{string:4,fret:5,degree:1},{string:2,fret:8,degree:1}]} />
Crossing onto the B string? Shift **one more** fret.
</Card>
`;

const example = () => splitFrontmatter(SECTION_8_EXAMPLE).data as Record<string, unknown>;

/** The example with some fields replaced (undefined removes a field). */
function lessonWith(changes: Record<string, unknown>): Record<string, unknown> {
  const lesson = { ...example(), ...changes };
  for (const [key, value] of Object.entries(changes)) if (value === undefined) delete lesson[key];
  return lesson;
}

const staticQuestion = (question: Record<string, unknown>) => ({
  quiz: [{ type: 'static', question: { kind: 'multipleChoice', prompt: 'Q?', ...question } }],
});

describe('lessonSchema', () => {
  it('accepts the section 8 example', () => {
    const lesson = lessonSchema.parse(example());
    expect(lesson.id).toBe('u2-l2-octave-shapes');
    expect(lesson.unit).toBe('u2');
    expect(lesson.order).toBe(2);
    expect(lesson.goals).toHaveLength(2);
    expect(lesson.srsTags).toEqual(['note']);
    expect(lesson.quiz).toHaveLength(3);
    expect(lesson.quiz[0]).toEqual({
      type: 'generated',
      generator: 'findOctave',
      params: { strings: [6, 5, 4], frets: [0, 10], naturalsOnly: true },
      count: 4,
    });
    expect(lesson.quiz[2]).toMatchObject({ type: 'static', question: { answer: 0 } });
    expect(lesson.tuning).toBeUndefined();
  });

  it('accepts a tuning override', () => {
    expect(lessonSchema.parse(lessonWith({ tuning: 'dropD' })).tuning).toBe('dropD');
  });

  it.each([
    ['no id', { id: undefined }],
    ['an id with spaces', { id: 'octave shapes' }],
    ['an id with capitals', { id: 'U2-Octaves' }],
    ['no unit', { unit: undefined }],
    ['order 0', { order: 0 }],
    ['a fractional order', { order: 1.5 }],
    ['an empty title', { title: '' }],
    ['no goals', { goals: [] }],
    ['negative xp', { xp: -5 }],
    ['an unknown SRS tag', { srsTags: ['chords'] }],
    ['an unknown tuning', { tuning: 'openG' }],
    ['an unknown field', { level: 3 }],
    ['an empty quiz', { quiz: [] }],
    [
      'an unknown generator',
      { quiz: [{ type: 'generated', generator: 'guessSong', params: {}, count: 1 }] },
    ],
    [
      'a count of 0',
      { quiz: [{ type: 'generated', generator: 'nameNote', params: {}, count: 0 }] },
    ],
    [
      'params that are a list',
      { quiz: [{ type: 'generated', generator: 'nameNote', params: [], count: 1 }] },
    ],
    ['an unknown quiz type', { quiz: [{ type: 'riddle' }] }],
    ['a static answer past the options', staticQuestion({ options: ['A', 'B'], answer: 2 })],
    ['a negative static answer', staticQuestion({ options: ['A', 'B'], answer: -1 })],
    ['a static question with one option', staticQuestion({ options: ['A'], answer: 0 })],
    ['repeated static options', staticQuestion({ options: ['A', 'A'], answer: 0 })],
    [
      'a static question with no prompt',
      staticQuestion({ prompt: '', options: ['A', 'B'], answer: 0 }),
    ],
  ])('rejects %s', (_, changes) => {
    expect(lessonSchema.safeParse(lessonWith(changes)).success).toBe(false);
  });

  it('says which field is wrong', () => {
    const result = lessonSchema.safeParse(lessonWith({ xp: 'ten' }));
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['xp']);
  });
});

describe('lessonSummarySchema', () => {
  it('keeps only what the path shows, so the quiz stays out of the first load', () => {
    const summary = lessonSummarySchema.parse(example());
    expect(Object.keys(summary).sort()).toEqual(['goals', 'id', 'order', 'title', 'unit', 'xp']);
  });
});

describe('unitSchema', () => {
  const unit = {
    id: 'u2',
    order: 2,
    title: 'Map the low strings',
    summary: 'Power chord roots on strings 6 and 5.',
    color: 'pelhamBlue',
    checkpointLessonId: 'u2-l5-checkpoint',
  };

  it('accepts a section 8 unit.yaml', () => {
    expect(unitSchema.parse(unit)).toEqual(unit);
  });

  it.each([
    ['no checkpoint', { checkpointLessonId: undefined }],
    ['a raw CSS color', { color: 'rgb(47, 106, 154)' }],
    ['an unknown color', { color: 'purple' }],
    ['order 0', { order: 0 }],
    ['an empty summary', { summary: '' }],
    ['an unknown field', { lessons: [] }],
  ])('rejects %s', (_, changes) => {
    const bad: Record<string, unknown> = { ...unit, ...changes };
    for (const [key, value] of Object.entries(changes)) if (value === undefined) delete bad[key];
    expect(unitSchema.safeParse(bad).success).toBe(false);
  });
});
