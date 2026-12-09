import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildQuestions, createRng, type Question } from '../../engine';
import { srsKind } from '../../engine/lessonRecord';
import {
  TUNINGS,
  chroma,
  formatNote,
  interval,
  midi,
  parseNote,
  scaleFormula,
  scaleNotes,
  type PitchClass,
  type ScaleId,
} from '../../theory';
import { scaleShapeNotes } from '../diagrams/positions';
import { lessonSchema, unitSchema } from '../schema';
import { parseYaml, splitFrontmatter } from './frontmatter';

// docs/PLAN.md C9: unit 9 as the syllabus (section 9) and the writing style guide (section 8) ask.

const DIR = 'content/units/09-pentatonics';
const SEEDS = 10;
/** Building the samples takes several seconds, and about four times that under coverage. */
const SAMPLING = 60_000;
const STANDARD = TUNINGS.standard;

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

const lesson = (n: string) => lessons().find((l) => l.name.startsWith(n))!;
const cardsOf = (text: string) =>
  [...text.matchAll(/<Card title="[^"]+">([\s\S]*?)<\/Card>/g)].map((m) => m[1]!);

/** The board of a question that is answered on, or read off, the neck. */
const boardOf = (q: Question) => ('board' in q.payload ? q.payload.board : undefined);

const generators = (n: string) =>
  lesson(n).meta.quiz.flatMap((s) => (s.type === 'generated' ? [s] : []));
const params = (n: string, generator: string) =>
  generators(n)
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

/** The props written on a diagram tag: root="A", scale="minorPent", position={1}. */
function propsOf(tag: string) {
  const text = (k: string) => new RegExp(`${k}="([^"]+)"`).exec(tag)?.[1];
  const num = (k: string) => {
    const v = new RegExp(`${k}=\\{(\\d+)\\}`).exec(tag)?.[1];
    return v === undefined ? undefined : Number(v);
  };
  return {
    root: text('root') as PitchClass,
    scale: text('scale') as ScaleId,
    position: num('position'),
    rootString: num('rootString') as 5 | 6 | undefined,
    minFret: num('minFret'),
  };
}

const shapesIn = (card: string) =>
  [...card.matchAll(/<ScaleShape\s[^>]*\/>/g)].map((m) => propsOf(m[0]));
const rowsIn = (card: string) =>
  [...card.matchAll(/<DegreeRow\s[^>]*\/>/g)].map((m) => propsOf(m[0]));
const framesOf = (shape: ReturnType<typeof propsOf>) =>
  scaleShapeNotes(shape, STANDARD).map((n) => n.fret);

describe('unit 9: pentatonics and blues', () => {
  it('is unit 9, with the seven lessons of the syllabus in order', () => {
    const unit = unitSchema.parse(parseYaml(readFileSync(`${DIR}/unit.yaml`, 'utf8'), 'unit.yaml'));
    expect(unit).toMatchObject({ id: 'u9', order: 9, title: 'Pentatonics and blues' });
    expect(lessons().map((l) => [l.meta.order, l.meta.title])).toEqual([
      [1, 'Minor pentatonic'],
      [2, 'Box 1'],
      [3, 'Boxes 2 and 3'],
      [4, 'Boxes 4 and 5'],
      [5, 'Major pentatonic'],
      [6, 'The blues note'],
      [7, 'Checkpoint'],
    ]);
    expect(new Set(lessons().map((l) => l.meta.unit))).toEqual(new Set(['u9']));
    expect(unit.checkpointLessonId).toBe(lessons()[6]!.meta.id);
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
    // 9.1 spells the minor pentatonic, and walks it along one string before any box.
    expect(params('01', 'spellScale')[0]).toMatchObject({ scales: ['minorPent'] });
    for (const p of params('01', 'completeScale')) {
      expect(p).toMatchObject({ scales: ['minorPent'], shape: 'string' });
    }
    expect(params('01', 'completeScale').length).toBeGreaterThan(0);
    // 9.2 to 9.4 are the five minor pentatonic boxes, in the order the lessons teach them.
    for (const [n, boxes] of [
      ['02', [1]],
      ['03', [2, 3]],
      ['04', [4, 5]],
    ] as const) {
      expect(params(n, 'completeScale').length, n).toBeGreaterThan(0);
      for (const p of params(n, 'completeScale')) {
        expect(p, n).toMatchObject({ scales: ['minorPent'], shape: 'pattern', boxes });
      }
    }
    // 9.5 finds roots on the neck and spells the major pentatonic.
    expect(generators('05').map((s) => s.generator)).toEqual(
      expect.arrayContaining(['findNote', 'spellScale']),
    );
    for (const p of [...params('05', 'spellScale'), ...params('05', 'scaleDegree')]) {
      expect(p).toMatchObject({ scales: ['majorPent'] });
    }
    // 9.6 adds the blues note: spelled, numbered and played in the one-position shape.
    expect(params('06', 'completeScale').length).toBeGreaterThan(0);
    for (const p of params('06', 'completeScale')) {
      expect(p).toMatchObject({ scales: ['blues'], shape: 'pattern' });
    }
    expect(params('06', 'spellScale')[0]).toMatchObject({ scales: ['blues'] });
    expect(params('06', 'scaleDegree')[0]).toMatchObject({ scales: ['blues'], degrees: [4] });
    // The checkpoint mixes the whole unit.
    expect(new Set(generators('07').map((s) => s.generator))).toEqual(
      new Set(['spellScale', 'scaleDegree', 'completeScale', 'findNote']),
    );
    const scales = new Set(
      generators('07')
        .filter((s) => s.generator === 'completeScale')
        .flatMap((s) => (s.params as { scales: ScaleId[] }).scales),
    );
    expect(scales).toEqual(new Set(['minorPent', 'majorPent', 'blues']));
  });

  // The generators number a major pentatonic's boxes from its own root: box 1 of C major is box 2 of
  // A minor. Lesson 5 teaches that the shapes are shared, so no question asks for a major box.
  it('never asks for a numbered major pentatonic box', () => {
    for (const { name, meta } of lessons()) {
      for (const spec of meta.quiz) {
        if (spec.type !== 'generated' || spec.generator !== 'completeScale') continue;
        const p = spec.params as { scales: ScaleId[]; shape: string };
        if (p.scales.includes('majorPent')) expect(p.shape, name).toBe('string');
      }
    }
  });

  // Lesson 6 teaches the blues shape with its root on string 6. A root at the nut (E) clips the shape
  // to frets 0 to 4, so it is not a copy of the shape the lesson draws, and no lesson asks for it.
  it('asks the blues shape only with the root on string 6 and away from the nut', () => {
    const asked = lessons().flatMap(({ meta }) =>
      meta.quiz.flatMap((s) =>
        s.type === 'generated' &&
        s.generator === 'completeScale' &&
        (s.params as { scales: ScaleId[] }).scales.includes('blues')
          ? [s.params as { roots: PitchClass[]; rootStrings: number[]; frets: number[] }]
          : [],
      ),
    );
    expect(asked.length).toBeGreaterThan(0);
    for (const p of asked) {
      expect(p.rootStrings).toEqual([6]);
      expect(p.roots).not.toContain('E');
    }
  });

  it('draws the blues shape of lesson 6 as box 1 plus the b5, in any key it shows', () => {
    const cards = cardsOf(lesson('06').text).flatMap(shapesIn);
    expect(cards.length).toBeGreaterThan(0);
    for (const s of cards) {
      const drawn = scaleShapeNotes(s, STANDARD);
      const b5 = drawn.filter((n) => n.label === 'b5');
      const rest = drawn.filter((n) => n.label !== 'b5').map((n) => [n.string, n.fret]);
      // Three b5 spots and the 12 notes of a pentatonic box 1 at the same frets: a true copy of A's.
      expect(b5, `${s.root} blues`).toHaveLength(3);
      const box = scaleShapeNotes(
        { ...s, scale: 'minorPent', rootString: undefined, position: 1 },
        STANDARD,
      );
      expect(rest.sort(), `${s.root} blues`).toEqual(box.map((n) => [n.string, n.fret]).sort());
    }
  });

  it(
    'shows the blue note on every blues board',
    () => {
      const blues = everyQuestion().filter(
        ({ q }) => q.type === 'completeScale' && q.prompt.includes(' blues'),
      );
      expect(blues.length).toBeGreaterThan(0);
      for (const { name, q } of blues) {
        const payload = q.payload as unknown as {
          board: { shown: { degree?: string }[] };
          reveal: { degree?: string }[];
        };
        const degrees = [...payload.board.shown, ...payload.reveal].map((n) => n.degree);
        expect(degrees, `${name}: ${q.prompt}`).toContain('b5');
      }
    },
    SAMPLING,
  );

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
            // A question with no board (what is the b5 of A blues?) differs by its options.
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

  // <PlayButton> plays what is typed, so each run it plays is checked against the diagram on its
  // card: a <DegreeRow> climbs the scale to the octave, a <ScaleShape> plays its notes from low to high.
  it('plays the scale or shape each card draws', () => {
    let played = 0;
    let ofShapes = 0;
    let buttons = 0;
    for (const { name, text } of lessons()) {
      buttons += [...text.matchAll(/<PlayButton\b/g)].length;
      for (const card of cardsOf(text)) {
        const button = /<PlayButton\s+notes=\{\[([^\]]+)\]\}/.exec(card);
        if (!button) continue;
        played++;
        const notes = button[1]!.split(',').map((n) => parseNote(n.trim().replaceAll("'", '')));
        const [row] = rowsIn(card);
        const [shape] = shapesIn(card);
        expect(row ?? shape, `${name}: a played run needs its diagram`).toBeDefined();
        if (row) {
          const start = midi(notes[0]!);
          expect(
            notes.map((n) => n.pc),
            `${name}: ${row.root} ${row.scale}`,
          ).toEqual([...scaleNotes(row.root, row.scale), row.root]);
          expect(
            notes.map((n) => midi(n) - start),
            `${name}: ${row.root} ${row.scale}`,
          ).toEqual([...scaleFormula(row.scale), 'P8'].map((i) => interval(i).semitones));
        } else {
          ofShapes++;
          const drawn = scaleShapeNotes(shape!, STANDARD);
          const byPitch = [...new Map(drawn.map((n) => [midi(n.note), n.note])).entries()]
            .sort(([a], [b]) => a - b)
            .map(([, n]) => formatNote(n));
          expect(notes.map(formatNote), `${name}: ${shape!.root} ${shape!.scale}`).toEqual(byPitch);
        }
      }
    }
    // Every button is read (a button written over several lines must not slip past), and the
    // shape branch ran: lesson 2 plays box 1.
    expect(played).toBe(buttons);
    expect(ofShapes).toBeGreaterThan(0);
  });

  // "frets 5 to 8" is src/theory's answer, not a number typed from memory.
  it('quotes the frets of each shape as src/theory places them', () => {
    let quoted = 0;
    for (const { name, text } of lessons()) {
      for (const card of cardsOf(text)) {
        const claim = /frets (\d+) to (\d+)/.exec(card);
        // A card on a shape that names fret numbers must word them so this test reads them.
        if (shapesIn(card).length > 0 && /\bfrets? \d+/.test(card)) {
          expect(claim, `${name}: a fret range the test can read ("frets 9 to 13")`).not.toBeNull();
        }
        if (!claim) continue;
        quoted++;
        const shapes = shapesIn(card);
        expect(shapes, `${name}: a quoted fret range needs one ScaleShape`).toHaveLength(1);
        const frets = framesOf(shapes[0]!);
        expect([Number(claim[1]), Number(claim[2])], `${name}: ${claim[0]}`).toEqual([
          Math.min(...frets),
          Math.max(...frets),
        ]);
      }
    }
    expect(quoted).toBeGreaterThan(0);
  });

  it('spells the scales the lessons list as src/theory does', () => {
    const list = (root: PitchClass, id: ScaleId) => scaleNotes(root, id).join(' ');
    expect(lesson('01').text).toContain(list('A', 'minorPent'));
    expect(lesson('01').text).toContain(list('E', 'minorPent'));
    expect(lesson('05').text).toContain(list('C', 'majorPent'));
    expect(lesson('05').text).toContain(list('A', 'minorPent'));
    expect(lesson('06').text).toContain(list('A', 'blues'));
  });

  // Lesson 5: a major pentatonic and its relative minor share notes, so the same frets serve both.
  it('draws the major pentatonic on the same frets as its relative minor', () => {
    const c = scaleNotes('C', 'majorPent').map((pc) => chroma(pc));
    const a = scaleNotes('A', 'minorPent').map((pc) => chroma(pc));
    expect([...c].sort((x, y) => x - y)).toEqual([...a].sort((x, y) => x - y));
    const shapes = cardsOf(lesson('05').text).flatMap(shapesIn);
    const major = shapes.filter((s) => s.scale === 'majorPent');
    const minor = shapes.filter((s) => s.scale === 'minorPent');
    expect(major.length).toBeGreaterThan(0);
    expect(minor.length).toBeGreaterThan(0);
    for (const m of major) {
      const same = (s: ReturnType<typeof propsOf>) =>
        JSON.stringify(
          scaleShapeNotes(s, STANDARD)
            .map((n) => [n.string, n.fret])
            .sort(),
        );
      expect(minor.map(same), `${m.root} major pentatonic has no minor twin on a card`).toContain(
        same(m),
      );
    }
  });
});
