import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildQuestions, createRng, type Question } from '../../engine';
import { srsKind } from '../../engine/lessonRecord';
import {
  TUNINGS,
  formatNote,
  interval,
  midiAt,
  noteAt,
  powerChordShape,
  type PitchClass,
  type TuningId,
} from '../../theory';
import { lessonSchema, unitSchema } from '../schema';
import { parseYaml, splitFrontmatter } from './frontmatter';

// docs/PLAN.md C5: unit 5 as the syllabus (section 9) and the writing style guide (section 8) ask.

const DIR = 'content/units/05-power-chords';
const SEEDS = 20;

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

/** Every question every lesson can ask, over a spread of seeds. */
function everyQuestion() {
  return lessons().flatMap(({ name, meta }) =>
    Array.from({ length: SEEDS }, (_, seed) =>
      buildQuestions(meta.quiz, TUNINGS[meta.tuning!], createRng(seed)),
    )
      .flat()
      .map((q) => ({ name, tuning: meta.tuning!, q })),
  );
}

const generators = (name: string) =>
  lessons()
    .find((l) => l.name.startsWith(name))!
    .meta.quiz.flatMap((s) => (s.type === 'generated' ? [s] : []));

/** The notes of each column of a tab that has any, low string first. */
function tabColumns(tab: string) {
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
    .map(([, notes]) => notes.sort((a, b) => b.string - a.string));
}

const tabs = () =>
  lessons().flatMap(({ name, text, meta }) =>
    [...text.matchAll(/<Tab\s+text=\{`([^`]+)`\}\s+label="([^"]+)"/g)].map((m) => ({
      name,
      tuning: meta.tuning as TuningId,
      text: m[1]!,
      label: m[2]!,
    })),
  );

describe('unit 5: power chords and riffs', () => {
  it('is unit 5, with the five lessons of the syllabus in order', () => {
    const unit = unitSchema.parse(parseYaml(readFileSync(`${DIR}/unit.yaml`, 'utf8'), 'unit.yaml'));
    expect(unit).toMatchObject({ id: 'u5', order: 5, title: 'Power chords and riffs' });
    expect(lessons().map((l) => [l.meta.order, l.meta.title])).toEqual([
      [1, 'What a power chord is'],
      [2, 'Root on 6 vs root on 5'],
      [3, 'Drop D'],
      [4, 'Power chord progressions'],
      [5, 'Checkpoint'],
    ]);
    expect(lessons().map((l) => l.meta.unit)).toEqual(['u5', 'u5', 'u5', 'u5', 'u5']);
    expect(unit.checkpointLessonId).toBe(lessons()[4]!.meta.id);
  });

  it('has 3 to 6 cards a lesson, and a single card on the checkpoint', () => {
    for (const l of lessons().slice(0, -1)) {
      expect(l.cards, l.name).toBeGreaterThanOrEqual(3);
      expect(l.cards, l.name).toBeLessThanOrEqual(6);
    }
    expect(lessons().at(-1)!.cards).toBe(1);
  });

  it('pins a tuning on every lesson: drop D for 5.3, standard for the rest', () => {
    expect(lessons().map((l) => l.meta.tuning)).toEqual([
      'standard',
      'standard',
      'dropD',
      'standard',
      'standard',
    ]);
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
    expect(generators('01').find((s) => s.generator === 'spellChord')?.params.qualities).toEqual([
      '5',
    ]);
    expect(generators('02').map((s) => s.generator)).toContain('placeShape');
    expect(generators('03').map((s) => s.generator)).toEqual(
      expect.arrayContaining(['placeShape', 'nameNote']),
    );
    for (const s of generators('03')) {
      const strings = s.generator === 'nameNote' ? s.params.strings : s.params.rootStrings;
      expect(strings).toEqual([6]);
    }
    for (const lesson of ['04', '05']) {
      const moves = generators(lesson).flatMap(
        (s) => (s.params.moves ?? []) as { interval: string; direction: string }[],
      );
      expect(moves, lesson).toContainEqual({ interval: 'P4', direction: 'up' });
      expect(moves, lesson).toContainEqual({ interval: 'M2', direction: 'down' });
    }
    // Both root strings get questions of their own, in 5.2 and again at the checkpoint.
    for (const lesson of ['02', '05']) {
      const plain = generators(lesson).filter(
        (s) => s.generator === 'placeShape' && !s.params.moves,
      );
      expect(
        plain.map((s) => s.params.rootStrings),
        lesson,
      ).toEqual(expect.arrayContaining([[6], [5]]));
    }
    expect(generators('05').map((s) => s.generator)).toContain('spellChord');
  });

  // E5 and F5 sit too low on string 6 to go down a whole step.
  it('does not promise the move down from every root', () => {
    const { text } = lessons().find((l) => l.name.startsWith('04'))!;
    expect(text).not.toContain('Both moves work from any root');
    expect(text).toContain('Down a whole step needs fret 2 or higher.');
  });

  it('tags only the review kinds its questions can create', () => {
    const asked = everyQuestion();
    for (const { name, meta } of lessons()) {
      const kinds = new Set(
        asked.flatMap((x) => (x.name === name && x.q.srsItemId ? [srsKind(x.q.srsItemId)] : [])),
      );
      for (const tag of meta.srsTags) expect([...kinds], `${name}: ${tag}`).toContain(tag);
    }
  });

  // <PlayButton> plays what is typed, so a chord's notes are checked against the diagram's shape.
  it('plays the chord each card draws', () => {
    let played = 0;
    for (const { name, text, meta } of lessons()) {
      for (const [, card] of text.matchAll(/<Card title="[^"]+">([\s\S]*?)<\/Card>/g)) {
        const button = /<PlayButton notes=\{\[([^\]]+)\]\} mode="chord"/.exec(card!);
        if (!button) continue;
        played++;
        const chord = /<PowerChord root="([^"]+)" string=\{(\d)\}( octave=\{false\})? \/>/.exec(
          card!,
        );
        expect(chord, name).not.toBeNull();
        const [, root, string, noOctave] = chord!;
        const shape = powerChordShape(root as PitchClass, Number(string), TUNINGS[meta.tuning!]);
        expect(
          button[1]!.split(',').map((n) => n.trim().replaceAll("'", '')),
          `${name}: ${root}5`,
        ).toEqual(shape.slice(0, noOctave ? 2 : 3).map((n) => formatNote(n.note)));
      }
    }
    expect(played).toBe(
      lessons().reduce((n, l) => n + [...l.text.matchAll(/mode="chord"/g)].length, 0),
    );
    expect(played).toBeGreaterThan(0);
  });

  it('never asks the same thing twice in a lesson', () => {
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
  });

  it('keeps every question board to six frets, so a portrait phone shows it without panning', () => {
    let boards = 0;
    for (const { name, tuning, q } of everyQuestion()) {
      const board = boardOf(q);
      if (!board) continue;
      boards++;
      const [from, to] = board.fretRange;
      expect(to - from + 1, `${name} ${tuning}: ${q.prompt}`).toBeLessThanOrEqual(6);
      for (const m of board.shown) {
        expect(m.fret >= from && m.fret <= to, `${name}: ${q.prompt}`).toBe(true);
      }
    }
    expect(boards).toBeGreaterThan(0);
  });

  // Lesson 5.4 teaches a 4th up as the same fret one string over, and a whole step down as two
  // frets back on the same string.
  it('can always answer a move the way the lesson teaches it', () => {
    let moves = 0;
    for (const { name, q } of everyQuestion()) {
      if (q.type !== 'placeShape' || !q.prompt.startsWith('This is ')) continue;
      moves++;
      const start = q.payload.board.shown[0]!;
      const taught = q.prompt.includes('up a perfect 4th')
        ? { string: start.string - 1, fret: start.fret }
        : { string: start.string, fret: start.fret - 2 };
      // It comes first, so it is the spot revealed, and its chord stays on the drawn board.
      expect(q.answer[0], `${name}: ${q.prompt} from ${start.string}:${start.fret}`).toEqual(
        taught,
      );
      for (const m of q.payload.shapes![0]!) {
        expect(m.fret, `${name}: ${q.prompt}`).toBeLessThanOrEqual(q.payload.board.fretRange[1]);
      }
    }
    expect(moves).toBeGreaterThan(0);
  });

  // <Tab> draws what is typed, so the frets in it are checked here against src/theory.
  it('writes every tab as the power chords its label names', () => {
    const found = tabs();
    expect(found.length).toBe(
      lessons().reduce((n, l) => n + [...l.text.matchAll(/<Tab\b/g)].length, 0),
    );
    expect(found.length).toBeGreaterThan(0);
    for (const { name, tuning, text, label } of found) {
      const t = TUNINGS[tuning];
      const roots = tabColumns(text).map((notes) => {
        const [root, fifth, octave] = notes;
        const base = midiAt(t, root!);
        expect(fifth!.string, `${name}: ${label}`).toBe(root!.string - 1);
        expect(midiAt(t, fifth!) - base, `${name}: ${label}`).toBe(interval('P5').semitones);
        if (octave) {
          expect(octave.string, `${name}: ${label}`).toBe(root!.string - 2);
          expect(midiAt(t, octave) - base, `${name}: ${label}`).toBe(interval('P8').semitones);
        }
        expect(notes.length, `${name}: ${label}`).toBeLessThanOrEqual(3);
        return `${noteAt(t, root!).pc}5`;
      });
      expect(label.match(/[A-G][#b]?5/g), `${name}: ${label}`).toEqual(roots);
    }
  });
});
