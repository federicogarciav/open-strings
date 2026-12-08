import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildQuestions, createRng, type Question } from '../../engine';
import { TUNINGS, TUNING_IDS, midiAt, parseNote, midi } from '../../theory';
import { lessonSchema, unitSchema } from '../schema';
import { parseYaml, splitFrontmatter } from './frontmatter';

// docs/PLAN.md C4: unit 4 as the syllabus (section 9) and the writing style guide (section 8) ask.

const DIR = 'content/units/04-intervals';
const SEEDS = 5;

const files = () =>
  readdirSync(DIR)
    .filter((f) => f.endsWith('.mdx'))
    .sort();

function lessons() {
  return files().map((name) => {
    const text = readFileSync(`${DIR}/${name}`, 'utf8');
    return {
      name,
      meta: lessonSchema.parse(splitFrontmatter(text, name).data),
      cards: [...text.matchAll(/<Card title="([^"]+)">/g)].length,
    };
  });
}

/** The tunings a lesson can be asked in: its own, or whichever the settings hold. */
const tuningsOf = (tuning?: (typeof TUNING_IDS)[number]) => (tuning ? [tuning] : [...TUNING_IDS]);

/** The board of a question that is answered on, or read off, the neck. */
const boardOf = (q: Question) => ('board' in q.payload ? q.payload.board : undefined);
const onTheNeck = (q: Question) => boardOf(q) !== undefined;

type Asked = { name: string; tuning: (typeof TUNING_IDS)[number]; q: Question };
let sampled: Asked[] | undefined;

/** Every lesson's quiz in each tuning it can be asked in, built once for the tests that sample. */
function everyQuestion(): Asked[] {
  sampled ??= lessons().flatMap(({ name, meta }) =>
    tuningsOf(meta.tuning).flatMap((tuning) =>
      Array.from({ length: SEEDS }, (_, seed) =>
        buildQuestions(meta.quiz, TUNINGS[tuning], createRng(seed)),
      )
        .flat()
        .map((q) => ({ name, tuning, q })),
    ),
  );
  return sampled;
}
/** Building the samples takes several seconds, and about four times that under coverage. */
const SAMPLING = 60_000;

describe('unit 4: intervals', () => {
  it('is unit 4, with the seven lessons of the syllabus in order', () => {
    const unit = unitSchema.parse(parseYaml(readFileSync(`${DIR}/unit.yaml`, 'utf8'), 'unit.yaml'));
    expect(unit).toMatchObject({ id: 'u4', order: 4, title: 'Intervals' });
    expect(lessons().map((l) => [l.meta.order, l.meta.title])).toEqual([
      [1, 'Whole and half steps'],
      [2, 'Naming intervals'],
      [3, 'Perfect 5th'],
      [4, 'Perfect 4th'],
      [5, 'Major vs minor 3rd'],
      [6, 'Shapes across strings'],
      [7, 'Checkpoint'],
    ]);
    expect(unit.checkpointLessonId).toBe(lessons()[6]!.meta.id);
  });

  it('has 3 to 6 cards a lesson, and a single card on the checkpoint', () => {
    for (const l of lessons().slice(0, -1)) {
      expect(l.cards, l.name).toBeGreaterThanOrEqual(3);
      expect(l.cards, l.name).toBeLessThanOrEqual(6);
    }
    expect(lessons().at(-1)!.cards).toBe(1);
  });

  it('asks 5 to 10 questions a lesson and 12 at the checkpoint, at least 60% on the neck', () => {
    for (const { name, meta } of lessons()) {
      const questions = buildQuestions(meta.quiz, TUNINGS.standard, createRng(1));
      if (meta.title === 'Checkpoint') expect(questions, name).toHaveLength(12);
      else {
        expect(questions.length, name).toBeGreaterThanOrEqual(5);
        expect(questions.length, name).toBeLessThanOrEqual(10);
      }
      expect(questions.filter(onTheNeck).length / questions.length, name).toBeGreaterThanOrEqual(
        0.6,
      );
    }
  });

  // Lessons whose cards or questions name a shape across two strings only hold in standard tuning.
  it('pins standard tuning from the 5th on, where the shapes depend on it', () => {
    expect(lessons().map((l) => l.meta.tuning ?? 'settings')).toEqual([
      'settings',
      'settings',
      'standard',
      'standard',
      'standard',
      'standard',
      'standard',
    ]);
  });

  // The board draws all six strings whatever the generator's params, so a right pitch left out of
  // the answer would be marked wrong.
  it(
    'never marks a right pitch wrong on a "tap the interval" question',
    () => {
      let asked = 0;
      for (const { name, tuning, q } of everyQuestion()) {
        if (q.type !== 'buildInterval') continue;
        asked++;
        const target = midi(parseNote(q.sound!.notes[1]!));
        const [from, to] = q.payload.board.fretRange;
        for (let string = 1; string <= 6; string++) {
          for (let fret = from; fret <= to; fret++) {
            if (midiAt(TUNINGS[tuning], { string, fret }) !== target) continue;
            expect(q.answer, `${name} ${tuning}: ${q.prompt}`).toContainEqual({ string, fret });
          }
        }
      }
      expect(asked).toBeGreaterThan(0);
    },
    SAMPLING,
  );

  // Steps are taught along one string; 4ths, 5ths and 3rds on the next string over.
  it(
    'can always be answered with the shape the lesson taught',
    () => {
      for (const { name, tuning, q } of everyQuestion()) {
        if (q.type !== 'buildInterval') continue;
        const root = q.payload.board.shown[0]!;
        const up = /half step|whole step/.test(q.prompt) ? 0 : 1;
        expect(
          q.answer.map((p) => root.string - p.string),
          `${name} ${tuning}: ${q.prompt} from string ${root.string}, fret ${root.fret}`,
        ).toContain(up);
      }
    },
    SAMPLING,
  );

  it('names 4ths and 5ths in 4.3 and 4.4 on the next string over, as their cards do', () => {
    let named = 0;
    for (const { name, q } of everyQuestion()) {
      if (q.type !== 'nameInterval' || !/^0[34]-/.test(name)) continue;
      named++;
      const [root, target] = boardOf(q)!.shown;
      expect(root!.string - target!.string, `${name}: ${q.prompt}`).toBe(1);
    }
    expect(named).toBeGreaterThan(0);
  });

  // Ids won't do here: they also carry the option order and the spec's fret window. Seeds 8 and 15
  // once showed the same dots twice in 4.2 and 4.3.
  it(
    'never shows the same prompt and dots twice in a lesson',
    () => {
      for (const { name, meta } of lessons()) {
        for (const tuning of tuningsOf(meta.tuning)) {
          for (const seed of [0, 1, 2, 3, 4, 8, 15]) {
            const asked = buildQuestions(meta.quiz, TUNINGS[tuning], createRng(seed)).map((q) =>
              JSON.stringify([q.prompt, boardOf(q)?.shown]),
            );
            expect(new Set(asked).size, `${name} ${tuning} seed ${seed}`).toBe(asked.length);
          }
        }
      }
    },
    SAMPLING,
  );

  it(
    'keeps every question board to six frets, so a portrait phone shows it without panning',
    () => {
      let boards = 0;
      for (const { name, tuning, q } of everyQuestion()) {
        const board = boardOf(q);
        if (!board) continue;
        boards++;
        const [from, to] = board.fretRange;
        expect(to - from + 1, `${name} ${tuning}: ${q.prompt}`).toBeLessThanOrEqual(6);
      }
      expect(boards).toBeGreaterThan(0);
    },
    SAMPLING,
  );
});
