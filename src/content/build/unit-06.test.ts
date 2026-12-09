import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildQuestions, createRng, type Question } from '../../engine';
import { srsKind } from '../../engine/lessonRecord';
import {
  TUNINGS,
  midi,
  parseNote,
  scaleFormula,
  scaleNotes,
  interval,
  type PitchClass,
} from '../../theory';
import { lessonSchema, unitSchema } from '../schema';
import { parseYaml, splitFrontmatter } from './frontmatter';

// docs/PLAN.md C6: unit 6 as the syllabus (section 9) and the writing style guide (section 8) ask.

const DIR = 'content/units/06-major-scale';
const SEEDS = 10;
/** Building the samples takes several seconds, and about four times that under coverage. */
const SAMPLING = 60_000;

const files = () =>
  readdirSync(DIR)
    .filter((f) => f.endsWith('.mdx'))
    .sort();

function lessons() {
  return files().map((name) => {
    const text = readFileSync(`${DIR}/${name}`, 'utf8');
    return {
      name,
      text,
      meta: lessonSchema.parse(splitFrontmatter(text, name).data),
      cards: [...text.matchAll(/<Card title="([^"]+)">/g)].length,
    };
  });
}

/** The board of a question that is answered on, or read off, the neck. */
const boardOf = (q: Question) => ('board' in q.payload ? q.payload.board : undefined);

const generators = (name: string) =>
  lessons()
    .find((l) => l.name.startsWith(name))!
    .meta.quiz.flatMap((s) => (s.type === 'generated' ? [s] : []));

const params = (name: string, generator: string) =>
  generators(name)
    .filter((s) => s.generator === generator)
    .map((s) => s.params as Record<string, unknown>);

let sampled: { name: string; q: Question }[] | undefined;
/** Every question every lesson can ask, over a spread of seeds, built once. */
function everyQuestion() {
  sampled ??= lessons().flatMap(({ name, meta }) =>
    Array.from({ length: SEEDS }, (_, seed) =>
      buildQuestions(meta.quiz, TUNINGS[meta.tuning!], createRng(seed)),
    )
      .flat()
      .map((q) => ({ name, q })),
  );
  return sampled;
}

describe('unit 6: the major scale', () => {
  it('is unit 6, with the nine lessons of the syllabus in order', () => {
    const unit = unitSchema.parse(parseYaml(readFileSync(`${DIR}/unit.yaml`, 'utf8'), 'unit.yaml'));
    expect(unit).toMatchObject({ id: 'u6', order: 6, title: 'The major scale' });
    expect(lessons().map((l) => [l.meta.order, l.meta.title])).toEqual([
      [1, 'The formula'],
      [2, 'C major'],
      [3, 'Scale degrees'],
      [4, 'Sharp keys: G and D'],
      [5, 'Flat keys: F and Bb'],
      [6, 'On one string'],
      [7, 'Shape: root on 6'],
      [8, 'Shape: root on 5'],
      [9, 'Checkpoint'],
    ]);
    expect(new Set(lessons().map((l) => l.meta.unit))).toEqual(new Set(['u6']));
    expect(unit.checkpointLessonId).toBe(lessons()[8]!.meta.id);
  });

  it('has 3 to 6 cards a lesson, and a single card on the checkpoint', () => {
    for (const l of lessons().slice(0, -1)) {
      expect(l.cards, l.name).toBeGreaterThanOrEqual(3);
      expect(l.cards, l.name).toBeLessThanOrEqual(6);
    }
    expect(lessons().at(-1)!.cards).toBe(1);
  });

  it('pins standard tuning on every lesson', () => {
    expect(new Set(lessons().map((l) => l.meta.tuning))).toEqual(new Set(['standard']));
  });

  it('asks 5 to 10 questions a lesson and 12 at the checkpoint, at least 60% on the neck', () => {
    for (const { name, meta } of lessons()) {
      const questions = buildQuestions(meta.quiz, TUNINGS[meta.tuning!], createRng(1));
      if (meta.title === 'Checkpoint') expect(questions, name).toHaveLength(12);
      else {
        expect(questions.length, name).toBeGreaterThanOrEqual(5);
        expect(questions.length, name).toBeLessThanOrEqual(10);
      }
      const onTheNeck = questions.filter((q) => boardOf(q) !== undefined).length;
      expect(onTheNeck / questions.length, name).toBeGreaterThanOrEqual(0.6);
    }
  });

  it('asks what the syllabus lists for each lesson', () => {
    expect(generators('01').map((s) => s.generator)).toEqual(
      expect.arrayContaining(['spellScale', 'buildInterval']),
    );
    expect(params('01', 'buildInterval')[0]!.intervals).toEqual(['m2', 'M2']);
    // Lesson 1 shows only C and G: a flat key would ask for a note it has not taught.
    expect(params('01', 'spellScale')[0]!.roots).toEqual(['C', 'G']);
    expect(params('02', 'spellScale')[0]!.roots).toEqual(['C']);
    expect(generators('02').map((s) => s.generator)).toContain('findNote');
    expect(generators('03').map((s) => s.generator)).toContain('scaleDegree');
    expect(params('04', 'spellScale')[0]!.roots).toEqual(['G', 'D', 'A']);
    expect(params('05', 'spellScale')[0]!.roots).toEqual(['F', 'Bb']);
    for (const lesson of ['01', '02', '03', '04', '05', '06']) {
      for (const p of params(lesson, 'completeScale')) {
        expect(p, lesson).toMatchObject({ scales: ['major'], shape: 'string' });
      }
    }
    for (const lesson of ['06', '07', '08']) {
      expect(params(lesson, 'completeScale').length, lesson).toBeGreaterThan(0);
    }
    for (const p of params('07', 'completeScale')) {
      expect(p).toMatchObject({ scales: ['major'], shape: 'pattern', rootStrings: [6] });
    }
    for (const p of params('08', 'completeScale')) {
      expect(p).toMatchObject({ scales: ['major'], shape: 'pattern' });
    }
    expect(params('08', 'completeScale').map((p) => p.rootStrings)).toContainEqual([5]);
    // The checkpoint mixes it all: spelling, degrees, one string and both shapes.
    const mixed = generators('09');
    expect(new Set(mixed.map((s) => s.generator))).toEqual(
      new Set(['spellScale', 'scaleDegree', 'completeScale']),
    );
    const shapes = params('09', 'completeScale').map((p) => `${p.shape}:${p.rootStrings ?? ''}`);
    expect(shapes).toEqual(expect.arrayContaining(['string:', 'pattern:6', 'pattern:5']));
  });

  it(
    'tags only the review kinds its questions can create',
    () => {
      const asked = everyQuestion();
      for (const { name, meta } of lessons()) {
        const kinds = new Set(
          asked.flatMap((x) => (x.name === name && x.q.srsItemId ? [srsKind(x.q.srsItemId)] : [])),
        );
        for (const tag of meta.srsTags) expect([...kinds], `${name}: ${tag}`).toContain(tag);
        for (const kind of kinds) expect(meta.srsTags, `${name}: ${kind}`).toContain(kind);
      }
    },
    SAMPLING,
  );

  it(
    'never asks the same thing twice in a lesson',
    () => {
      for (const { name, meta } of lessons()) {
        for (let seed = 0; seed < SEEDS; seed++) {
          const asked = buildQuestions(meta.quiz, TUNINGS[meta.tuning!], createRng(seed)).map(
            (q) => `${q.prompt} ${JSON.stringify(boardOf(q)?.shown ?? [])}`,
          );
          expect(new Set(asked).size, `${name} seed ${seed}: ${asked.join(' / ')}`).toBe(
            asked.length,
          );
        }
      }
    },
    SAMPLING,
  );

  // <PlayButton> plays what is typed, so each scale it plays is checked against src/theory: the
  // card's <StepPattern root> names the key, and the notes must climb its major scale to the octave.
  it('plays the major scale each card draws', () => {
    let played = 0;
    for (const { name, text } of lessons()) {
      for (const [, card] of text.matchAll(/<Card title="[^"]+">([\s\S]*?)<\/Card>/g)) {
        const button = /<PlayButton notes=\{\[([^\]]+)\]\}/.exec(card!);
        if (!button) continue;
        played++;
        const root = /<StepPattern scale="major" root="([^"]+)"/.exec(card!)?.[1] as PitchClass;
        expect(root, `${name}: a played scale needs its StepPattern`).toBeDefined();
        const notes = button[1]!.split(',').map((n) => parseNote(n.trim().replaceAll("'", '')));
        const start = midi(notes[0]!);
        expect(
          notes.map((n) => n.pc),
          `${name}: ${root} major`,
        ).toEqual([...scaleNotes(root, 'major'), root]);
        expect(
          notes.map((n) => midi(n) - start),
          `${name}: ${root} major`,
        ).toEqual([...scaleFormula('major'), 'P8'].map((i) => interval(i).semitones));
      }
    }
    expect(played).toBeGreaterThan(0);
  });
});
