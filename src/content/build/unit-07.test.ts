import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildQuestions, createRng, type Question } from '../../engine';
import { srsKind } from '../../engine/lessonRecord';
import {
  TUNINGS,
  interval,
  keyScale,
  keySignature,
  midi,
  noteAt,
  parseNote,
  scaleFormula,
  scaleNotes,
  type PitchClass,
} from '../../theory';
import { lessonSchema, unitSchema } from '../schema';
import { parseYaml, splitFrontmatter } from './frontmatter';

// docs/PLAN.md C7: unit 7 as the syllabus (section 9) and the writing style guide (section 8) ask.

const DIR = 'content/units/07-keys';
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

const cardsOf = (text: string) =>
  [...text.matchAll(/<Card title="[^"]+">([\s\S]*?)<\/Card>/g)].map((m) => m[1]!);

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

/** The notes of each column of a tab that has any, low string first. */
function tabNotes(tab: string): PitchClass[] {
  const lines = tab
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '');
  const columns = new Map<number, { string: number; fret: number }[]>();
  lines.forEach((line, i) => {
    for (const m of line.matchAll(/\d+/g)) {
      const at = columns.get(m.index) ?? [];
      at.push({ string: i + 1, fret: Number(m[0]) });
      columns.set(m.index, at);
    }
  });
  return [...columns.entries()]
    .sort(([a], [b]) => a - b)
    .flatMap(([, notes]) => notes.map((p) => noteAt(TUNINGS.standard, p).pc));
}

describe('unit 7: keys', () => {
  it('is unit 7, with the six lessons of the syllabus in order', () => {
    const unit = unitSchema.parse(parseYaml(readFileSync(`${DIR}/unit.yaml`, 'utf8'), 'unit.yaml'));
    expect(unit).toMatchObject({ id: 'u7', order: 7, title: 'Keys' });
    expect(lessons().map((l) => [l.meta.order, l.meta.title])).toEqual([
      [1, 'What a key is'],
      [2, 'Circle of fifths (sharps)'],
      [3, 'Flat side'],
      [4, 'Guitar keys'],
      [5, 'Find the key of a riff'],
      [6, 'Checkpoint'],
    ]);
    expect(new Set(lessons().map((l) => l.meta.unit))).toEqual(new Set(['u7']));
    expect(unit.checkpointLessonId).toBe(lessons()[5]!.meta.id);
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
    expect(
      lessons()[0]!.meta.quiz.filter((s) => s.type === 'static').length,
      'lesson 1 asks multipleChoice',
    ).toBeGreaterThan(0);
    // 7.2 asks for sharps and 7.3 for flats: every tonic must have that kind of signature.
    for (const [lesson, type] of [
      ['02', 'sharps'],
      ['03', 'flats'],
    ] as const) {
      const keyQs = params(lesson, 'keyQuestion');
      expect(keyQs.length, lesson).toBeGreaterThan(0);
      for (const p of keyQs) {
        expect(p.kinds, lesson).toEqual(['signature']);
        for (const tonic of p.tonics as PitchClass[]) {
          expect(keySignature({ tonic, mode: 'major' }).type, `${lesson}: ${tonic}`).toBe(type);
        }
      }
    }
    // 7.4 is about E, A, D and G.
    for (const p of params('04', 'keyQuestion')) {
      expect(p.tonics).toEqual(['E', 'A', 'D', 'G']);
    }
    expect(generators('04').map((s) => s.generator)).toContain('keyQuestion');
    expect(generators('05').map((s) => s.generator)).toContain('keyFromNotes');
    expect(new Set(generators('06').map((s) => s.generator))).toEqual(
      new Set(['keyQuestion', 'keyFromNotes', 'completeScale']),
    );
    const shapes = params('06', 'completeScale').map((p) => `${p.shape}:${p.rootStrings ?? ''}`);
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
            // A question with no board (which key has these notes?) differs by its notes and options.
            (q) => `${q.prompt} ${JSON.stringify(boardOf(q)?.shown ?? q.payload)}`,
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
  // card's diagram names the key, and the notes must climb its major scale to the octave.
  it('plays the major scale each card draws', () => {
    let played = 0;
    for (const { name, text } of lessons()) {
      for (const card of cardsOf(text)) {
        const button = /<PlayButton notes=\{\[([^\]]+)\]\}/.exec(card);
        if (!button) continue;
        played++;
        const root = /<(?:StepPattern|DegreeRow)\b[^>]*\broot="([^"]+)"/.exec(card)?.[1] as
          PitchClass | undefined;
        expect(root, `${name}: a played scale needs its diagram`).toBeDefined();
        const notes = button[1]!.split(',').map((n) => parseNote(n.trim().replaceAll("'", '')));
        const start = midi(notes[0]!);
        expect(
          notes.map((n) => n.pc),
          `${name}: ${root} major`,
        ).toEqual([...scaleNotes(root!, 'major'), root]);
        expect(
          notes.map((n) => midi(n) - start),
          `${name}: ${root} major`,
        ).toEqual([...scaleFormula('major'), 'P8'].map((i) => interval(i).semitones));
      }
    }
    expect(played).toBeGreaterThan(0);
  });

  // <Tab> draws what is typed, so the notes in it are checked against the label that names them.
  it('writes every tab as the notes its label names', () => {
    const found = lessons().flatMap(({ name, text }) =>
      [...text.matchAll(/<Tab\s+text=\{`([^`]+)`\}\s+label="Tab: ([^"]+)"/g)].map((m) => ({
        name,
        text: m[1]!,
        label: m[2]!,
      })),
    );
    expect(found.length).toBe(
      lessons().reduce((n, l) => n + [...l.text.matchAll(/<Tab\b/g)].length, 0),
    );
    expect(found.length).toBeGreaterThan(0);
    for (const { name, text, label } of found) {
      expect(tabNotes(text), `${name}: ${label}`).toEqual(label.split(', '));
    }
  });

  // The riffs of 7.5 are in the key the lesson says they are.
  it('keeps the riff tabs inside G major', () => {
    const riffs = [...lessons()[4]!.text.matchAll(/<Tab\s+text=\{`([^`]+)`\}/g)].map((m) => m[1]!);
    expect(riffs.length).toBeGreaterThanOrEqual(3);
    const g = keyScale({ tonic: 'G', mode: 'major' });
    for (const riff of riffs) for (const pc of tabNotes(riff)) expect(g).toContain(pc);
  });

  // The open-string boards of 7.4 mark each open string with its degree in the key they name.
  it('marks the open strings with their degree in the key the label names', () => {
    let boards = 0;
    for (const card of cardsOf(lessons()[3]!.text)) {
      const key = /label="Open strings in ([A-G][#b]?) major"/.exec(card)?.[1] as
        PitchClass | undefined;
      if (!key) continue;
      boards++;
      const scale = keyScale({ tonic: key, mode: 'major' });
      const marks = [...card.matchAll(/\{ string: (\d), fret: 0, degree: (\d) \}/g)].map((m) => ({
        string: Number(m[1]),
        degree: Number(m[2]),
      }));
      // Every open string that is a note of the key, and no other.
      const expected = [6, 5, 4, 3, 2, 1].flatMap((string) => {
        const pc = noteAt(TUNINGS.standard, { string, fret: 0 }).pc;
        const at = scale.findIndex((n) => n === pc);
        return at < 0 ? [] : [{ string, degree: at + 1 }];
      });
      expect(marks, `open strings in ${key} major`).toEqual(expected);
    }
    expect(boards).toBeGreaterThanOrEqual(3);
  });
});
