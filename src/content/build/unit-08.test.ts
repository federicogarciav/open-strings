import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildQuestions, createRng, type Question } from '../../engine';
import { srsKind } from '../../engine/lessonRecord';
import {
  TUNINGS,
  chordForNumeral,
  chordNotes,
  diatonicTriads,
  interval,
  midiAt,
  noteAt,
  parseNote,
  triadShape,
  type ChordQuality,
  type PitchClass,
} from '../../theory';
import { lessonSchema, unitSchema } from '../schema';
import { parseYaml, splitFrontmatter } from './frontmatter';

// docs/PLAN.md C8: unit 8 as the syllabus (section 9) and the writing style guide (section 8) ask.

const DIR = 'content/units/08-chords';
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

/** The chord symbols of some numerals of a major key, as a lesson lists them: "G, D, Em, C". */
const chords = (tonic: PitchClass, numerals: string[]) =>
  numerals.map((n) => chordForNumeral({ tonic, mode: 'major' }, n).symbol).join(', ');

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

describe('unit 8: chords and progressions', () => {
  it('is unit 8, with the eight lessons of the syllabus in order', () => {
    const unit = unitSchema.parse(parseYaml(readFileSync(`${DIR}/unit.yaml`, 'utf8'), 'unit.yaml'));
    expect(unit).toMatchObject({ id: 'u8', order: 8, title: 'Chords and progressions' });
    expect(lessons().map((l) => [l.meta.order, l.meta.title])).toEqual([
      [1, 'Triads'],
      [2, 'Major, minor, diminished'],
      [3, 'Chords in a key'],
      [4, 'Roman numerals'],
      [5, 'The pop punk progression'],
      [6, 'I-IV-V and punk'],
      [7, 'Triad shapes up top'],
      [8, 'Checkpoint'],
    ]);
    expect(new Set(lessons().map((l) => l.meta.unit))).toEqual(new Set(['u8']));
    expect(unit.checkpointLessonId).toBe(lessons()[7]!.meta.id);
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
    expect(params('01', 'spellChord')[0]!.qualities).toEqual(['maj']);
    expect(params('02', 'spellChord')[0]!.qualities).toEqual(['maj', 'min', 'dim']);
    expect(params('03', 'keyQuestion')[0]!.kinds).toEqual(['chordOf']);
    expect(new Set(params('04', 'keyQuestion').flatMap((p) => p.kinds as string[]))).toEqual(
      new Set(['chordOf', 'numeralOf']),
    );
    // 8.5 transposes I V vi IV: the questions ask those four numerals in many keys.
    expect(params('05', 'keyQuestion')[0]!.numerals).toEqual(['I', 'V', 'vi', 'IV']);
    // 8.6 moves a power chord up a 4th (I to IV) and up a whole step (IV to V).
    const moves = params('06', 'placeShape').flatMap(
      (p) => (p.moves ?? []) as { interval: string; direction: string }[],
    );
    expect(moves).toContainEqual({ interval: 'P4', direction: 'up' });
    expect(moves).toContainEqual({ interval: 'M2', direction: 'up' });
    for (const p of params('07', 'placeShape')) expect(p).toMatchObject({ shape: 'triad' });
    expect(params('07', 'placeShape').length).toBeGreaterThan(0);
    // The checkpoint mixes it all.
    expect(new Set(generators('08').map((s) => s.generator))).toEqual(
      new Set(['spellChord', 'keyQuestion', 'buildInterval', 'placeShape']),
    );
    const shapes = params('08', 'placeShape').map((p) => (p.moves ? 'moves' : (p.shape as string)));
    expect(shapes).toEqual(expect.arrayContaining(['power', 'moves', 'triad']));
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
            // A question with no board (what is the IV chord?) differs by its options.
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

  // <PlayButton> plays what is typed, so a chord it plays is checked against the chord the card's
  // diagram draws: the same notes, in any order and octave.
  it('plays the chord each card draws', () => {
    let played = 0;
    for (const { name, text } of lessons()) {
      for (const card of cardsOf(text)) {
        const button = /<PlayButton notes=\{\[([^\]]+)\]\} mode="chord"/.exec(card);
        if (!button) continue;
        played++;
        // The diagram is a ChordBox (root and quality) or a PowerChord (root and 5th).
        const chord =
          /<ChordBox root="([^"]+)" quality="([^"]+)"/.exec(card) ??
          /<PowerChord root="([^"]+)"/.exec(card);
        expect(chord, `${name}: a played chord needs its chord diagram`).not.toBeNull();
        const [, root, quality = '5'] = chord!;
        const pcs = button[1]!.split(',').map((n) => parseNote(n.trim().replaceAll("'", '')).pc);
        expect(new Set(pcs), `${name}: ${root} ${quality}`).toEqual(
          new Set(chordNotes(root as PitchClass, quality as ChordQuality)),
        );
      }
    }
    expect(played).toBeGreaterThan(0);
  });

  // The chord names a lesson lists are the key's own, from src/theory.
  it('lists the chords of a key as src/theory spells them', () => {
    const all = [1, 2, 3, 4, 5, 6, 7].map(
      (n) => ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°'][n - 1]!,
    );
    const three = lesson('03').text;
    for (const tonic of ['C', 'G'] as const) {
      expect(three, `${tonic} major`).toContain(chords(tonic, all));
      expect(diatonicTriads({ tonic, mode: 'major' }).map((c) => c.symbol)).toHaveLength(7);
    }
    const four = lesson('04').text;
    for (const tonic of ['C', 'G'] as const) {
      expect(four, `I-V-vi-IV in ${tonic}`).toContain(chords(tonic, ['I', 'V', 'vi', 'IV']));
    }
    const five = lesson('05').text;
    expect(five).toContain(chords('G', ['I', 'V', 'vi', 'IV']));
    expect(five).toContain(chords('D', ['I', 'V', 'vi', 'IV']));
    expect(five).toContain(chords('C', ['vi', 'IV', 'I', 'V']));
  });

  // The frets a lesson quotes for a triad are src/theory's.
  it('quotes the frets of each small triad as src/theory places them', () => {
    const seven = lesson('07').text;
    const frets = (root: PitchClass, q: 'maj' | 'min') =>
      triadShape(root, q, TUNINGS.standard)
        .map((n) => n.fret)
        .join(', ');
    expect(seven).toContain(`D major is ${frets('D', 'maj')}`);
    expect(seven).toContain(`D minor is ${frets('D', 'min')}`);
    expect(seven).toContain(`A minor is ${frets('A', 'min')}`);
  });

  // <Tab> draws what is typed, so the frets in it are checked here against src/theory.
  it('writes every tab as the power chords its label names', () => {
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
    const t = TUNINGS.standard;
    for (const { name, text, label } of found) {
      const roots = tabColumns(text).map((notes) => {
        const [root, fifth, octave] = notes;
        const base = midiAt(t, root!);
        expect(fifth!.string, `${name}: ${label}`).toBe(root!.string - 1);
        expect(midiAt(t, fifth!) - base, `${name}: ${label}`).toBe(interval('P5').semitones);
        expect(octave!.string, `${name}: ${label}`).toBe(root!.string - 2);
        expect(midiAt(t, octave!) - base, `${name}: ${label}`).toBe(interval('P8').semitones);
        return `${noteAt(t, root!).pc}5`;
      });
      expect(label.split(', '), `${name}: ${label}`).toEqual(roots);
    }
  });
});
