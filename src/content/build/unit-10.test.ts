import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildQuestions, createRng, type Question } from '../../engine';
import { srsKind } from '../../engine/lessonRecord';
import {
  TUNINGS,
  chordNotes,
  chroma,
  diatonicTriads,
  formatNote,
  interval,
  midi,
  parseNote,
  relativeKey,
  scaleDegreeLabels,
  scaleFormula,
  scaleNotes,
  type ChordQuality,
  type PitchClass,
  type ScaleId,
} from '../../theory';
import { scaleShapeNotes } from '../diagrams/positions';
import { lessonSchema, unitSchema } from '../schema';
import { parseYaml, splitFrontmatter } from './frontmatter';

// docs/PLAN.md C10: unit 10 as the syllabus (section 9) and the writing style guide (section 8) ask.

const DIR = 'content/units/10-minor-modes';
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

/** The props written on a diagram tag: root="A", scale="naturalMinor", rootString={6}. */
function propsOf(tag: string) {
  const text = (k: string) => new RegExp(`${k}="([^"]+)"`).exec(tag)?.[1];
  const num = (k: string) => {
    const v = new RegExp(`${k}=\\{(\\d+)\\}`).exec(tag)?.[1];
    return v === undefined ? undefined : Number(v);
  };
  const list = (k: string) =>
    new RegExp(`${k}=\\{\\[([^\\]]*)\\]\\}`)
      .exec(tag)?.[1]
      ?.split(',')
      .map((x) => x.trim().replaceAll("'", '').replaceAll('"', ''))
      .filter((x) => x !== '');
  return {
    root: text('root') as PitchClass,
    scale: text('scale') as ScaleId,
    quality: text('quality') as ChordQuality,
    position: num('position'),
    rootString: num('rootString') as 5 | 6 | undefined,
    minFret: num('minFret'),
    highlight: list('highlight'),
  };
}

const shapesIn = (card: string) =>
  [...card.matchAll(/<ScaleShape\s[^>]*\/>/g)].map((m) => propsOf(m[0]));
const rowsIn = (card: string) =>
  [...card.matchAll(/<DegreeRow\s[^>]*\/>/g)].map((m) => propsOf(m[0]));
const chordsIn = (card: string) =>
  [...card.matchAll(/<ChordBox\s[^>]*\/>/g)].map((m) => propsOf(m[0]));
const framesOf = (shape: ReturnType<typeof propsOf>) =>
  scaleShapeNotes(shape, STANDARD).map((n) => n.fret);

describe('unit 10: minor keys and modes', () => {
  it('is unit 10, with the eight lessons of the syllabus in order', () => {
    const unit = unitSchema.parse(parseYaml(readFileSync(`${DIR}/unit.yaml`, 'utf8'), 'unit.yaml'));
    expect(unit).toMatchObject({ id: 'u10', order: 10, title: 'Minor keys and modes' });
    expect(lessons().map((l) => [l.meta.order, l.meta.title])).toEqual([
      [1, 'Natural minor'],
      [2, 'Relative minor'],
      [3, 'Minor scale shapes'],
      [4, 'Chords in minor'],
      [5, 'Harmonic minor'],
      [6, 'Modes as colors'],
      [7, 'Phrygian for metal'],
      [8, 'Checkpoint'],
    ]);
    expect(new Set(lessons().map((l) => l.meta.unit))).toEqual(new Set(['u10']));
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
    // 10.1 spells natural minor, and walks it along one string.
    expect(params('01', 'spellScale')[0]).toMatchObject({ scales: ['naturalMinor'] });
    expect(params('01', 'completeScale').length).toBeGreaterThan(0);
    for (const p of params('01', 'completeScale')) {
      expect(p).toMatchObject({ scales: ['naturalMinor'], shape: 'string' });
    }
    // 10.2 asks for the relative key.
    expect(params('02', 'keyQuestion')[0]).toMatchObject({ kinds: ['relative'] });
    // 10.3 places the one-position natural minor shape, with the root on 6 and on 5.
    const rootStrings = params('03', 'completeScale').flatMap((p) => p.rootStrings as number[]);
    expect(new Set(rootStrings)).toEqual(new Set([5, 6]));
    for (const p of params('03', 'completeScale')) {
      expect(p).toMatchObject({ scales: ['naturalMinor'], shape: 'pattern' });
    }
    // 10.4 asks about the chords of a minor key.
    expect(params('04', 'keyQuestion').length).toBeGreaterThan(0);
    for (const p of params('04', 'keyQuestion')) expect(p).toMatchObject({ modes: ['minor'] });
    // 10.5 spells harmonic minor and plays its shape.
    expect(params('05', 'spellScale')[0]).toMatchObject({ scales: ['harmonicMinor'] });
    for (const p of params('05', 'completeScale')) {
      expect(p).toMatchObject({ scales: ['harmonicMinor'], shape: 'pattern' });
    }
    // 10.6 spells the four modes the lesson teaches, and never locrian.
    const modes = new Set(
      generators('06').flatMap((s) => (s.params as { scales?: ScaleId[] }).scales ?? []),
    );
    expect(modes).toEqual(new Set(['dorian', 'phrygian', 'mixolydian', 'lydian']));
    // 10.7 plays phrygian.
    for (const p of params('07', 'completeScale')) {
      expect(p).toMatchObject({ scales: ['phrygian'] });
    }
    expect(params('07', 'completeScale').length).toBeGreaterThan(0);
    // The checkpoint mixes the whole unit.
    expect(new Set(generators('08').map((s) => s.generator))).toEqual(
      new Set(['spellScale', 'scaleDegree', 'completeScale', 'keyQuestion']),
    );
    const scales = new Set(
      generators('08')
        .filter((s) => s.generator === 'completeScale')
        .flatMap((s) => (s.params as { scales: ScaleId[] }).scales),
    );
    expect(scales).toEqual(
      new Set(['naturalMinor', 'harmonicMinor', 'dorian', 'phrygian', 'mixolydian', 'lydian']),
    );
  });

  // A root on an open string puts the shape against the nut, so it is clipped and no longer a copy
  // of the shape the lesson draws. No pattern question asks for one.
  it('asks shapes only with roots that leave the whole shape on the neck', () => {
    for (const { name, meta } of lessons()) {
      for (const spec of meta.quiz) {
        if (spec.type !== 'generated' || spec.generator !== 'completeScale') continue;
        const p = spec.params as { shape: string; roots: PitchClass[]; rootStrings?: number[] };
        if (p.shape !== 'pattern') continue;
        const open = p.rootStrings?.includes(6) ? 'E' : 'A';
        if (p.rootStrings?.length === 1) expect(p.roots, name).not.toContain(open);
      }
    }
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
  // card: a <DegreeRow> climbs the scale to the octave, a <ScaleShape> plays its notes low to high,
  // and a <ChordBox> sounds the notes of its chord.
  it('plays the scale, shape or chord each card draws', () => {
    let buttons = 0;
    let played = 0;
    for (const { name, text } of lessons()) {
      buttons += [...text.matchAll(/<PlayButton\b/g)].length;
      for (const card of cardsOf(text)) {
        const button = /<PlayButton\s+notes=\{\[([^\]]+)\]\}(?:\s+mode="(\w+)")?/.exec(card);
        if (!button) continue;
        played++;
        const notes = button[1]!.split(',').map((n) => parseNote(n.trim().replaceAll("'", '')));
        const [row] = rowsIn(card);
        const [shape] = shapesIn(card);
        const [chord] = chordsIn(card);
        if (row && button[2] !== 'chord') {
          const start = midi(notes[0]!);
          expect(
            notes.map((n) => n.pc),
            `${name}: ${row.root} ${row.scale}`,
          ).toEqual([...scaleNotes(row.root, row.scale), row.root]);
          expect(
            notes.map((n) => midi(n) - start),
            `${name}: ${row.root} ${row.scale}`,
          ).toEqual([...scaleFormula(row.scale), 'P8'].map((i) => interval(i).semitones));
        } else if (shape) {
          const drawn = scaleShapeNotes(shape, STANDARD);
          const byPitch = [...new Map(drawn.map((n) => [midi(n.note), n.note])).entries()]
            .sort(([a], [b]) => a - b)
            .map(([, n]) => formatNote(n));
          expect(notes.map(formatNote), `${name}: ${shape.root} ${shape.scale}`).toEqual(byPitch);
        } else if (chord) {
          expect(
            [...new Set(notes.map((n) => chroma(n.pc)))].sort(),
            `${name}: ${chord.root} ${chord.quality}`,
          ).toEqual([...new Set(chordNotes(chord.root, chord.quality).map(chroma))].sort());
        } else {
          // A tab or a fretboard: the card names no scale or chord to compare with here.
          expect(notes.length, name).toBeGreaterThan(0);
        }
      }
    }
    expect(played).toBe(buttons);
  });

  // "frets 5 to 8" is src/theory's answer, not a number typed from memory.
  it('quotes the frets of each shape as src/theory places them', () => {
    let quoted = 0;
    for (const { name, text } of lessons()) {
      for (const card of cardsOf(text)) {
        const claim = /frets (\d+) to (\d+)/.exec(card);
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
    expect(lesson('01').text).toContain(list('A', 'naturalMinor'));
    expect(lesson('01').text).toContain(list('E', 'naturalMinor'));
    expect(lesson('05').text).toContain(list('A', 'harmonicMinor'));
    for (const mode of ['dorian', 'phrygian', 'mixolydian', 'lydian'] as const) {
      expect(lesson('06').text, mode).toContain(list('A', mode));
    }
    expect(lesson('07').text).toContain(list('E', 'phrygian'));
  });

  // Lesson 2: a major key and its relative minor share notes, and the minor starts on the 6th.
  it('draws relative keys that share their notes and meet on the 6th degree', () => {
    const c = scaleNotes('C', 'major');
    const a = scaleNotes('A', 'naturalMinor');
    expect([...c.map(chroma)].sort((x, y) => x - y)).toEqual(
      [...a.map(chroma)].sort((x, y) => x - y),
    );
    expect(relativeKey({ tonic: 'C', mode: 'major' })).toEqual({ tonic: 'A', mode: 'minor' });
    expect(c[5]).toBe('A');
    const text = lesson('02').text;
    expect(text).toContain(c.join(' '));
    expect(text).toContain(a.join(' '));
  });

  // Lesson 4 lists the chords of A minor: they come from src/theory, not from memory.
  it('names the chords of A minor as src/theory builds them', () => {
    const triads = diatonicTriads({ tonic: 'A', mode: 'minor' });
    const text = lesson('04').text;
    expect(triads.map((t) => t.numeral)).toEqual(['i', 'ii°', 'III', 'iv', 'v', 'VI', 'VII']);
    expect(text).toContain(triads.map((t) => t.symbol).join(', '));
    expect(text).toContain('i ii° III iv v VI VII');
    expect(text).toContain('i-VI-III-VII');
    // Every chord drawn is a chord of A minor, with the quality that key gives it.
    const drawn = cardsOf(text).flatMap(chordsIn);
    expect(drawn.length).toBeGreaterThan(0);
    for (const c of drawn) {
      const match = triads.find((t) => chroma(t.notes[0]!) === chroma(c.root));
      expect(match, `${c.root} ${c.quality} is not a chord of A minor`).toBeDefined();
      expect(chordNotes(c.root, c.quality).map(chroma), `${c.root} ${c.quality}`).toEqual(
        match!.notes.map(chroma),
      );
    }
  });

  // Lesson 5: harmonic minor is natural minor with the 7th raised a half step.
  it('draws harmonic minor as natural minor with a raised 7th', () => {
    const nat = scaleNotes('A', 'naturalMinor');
    const harm = scaleNotes('A', 'harmonicMinor');
    const changed = harm.flatMap((pc, i) => (chroma(pc) !== chroma(nat[i]!) ? [i] : []));
    expect(changed).toEqual([6]);
    expect((chroma(harm[6]!) - chroma(nat[6]!) + 12) % 12).toBe(1);
    const rows = cardsOf(lesson('05').text).flatMap(rowsIn);
    expect(rows.some((r) => r.scale === 'harmonicMinor' && r.highlight?.join() === '7')).toBe(true);
  });

  // Lesson 6: each mode differs from the scale it is compared with by the one degree that is
  // highlighted, and the card compares it with the right parent.
  it('highlights the one degree each mode changes from its parent scale', () => {
    const parent: Partial<Record<ScaleId, ScaleId>> = {
      dorian: 'naturalMinor',
      phrygian: 'naturalMinor',
      mixolydian: 'major',
      lydian: 'major',
    };
    const seen = new Set<ScaleId>();
    for (const card of cardsOf(lesson('06').text)) {
      for (const row of rowsIn(card)) {
        const base = parent[row.scale];
        if (!base) continue;
        seen.add(row.scale);
        const labels = scaleDegreeLabels(row.scale);
        const mode = scaleNotes(row.root, row.scale);
        const ref = scaleNotes(row.root, base);
        const changed = mode.flatMap((pc, i) =>
          chroma(pc) !== chroma(ref[i]!) ? [labels[i]!] : [],
        );
        expect(changed, `${row.root} ${row.scale}`).toHaveLength(1);
        expect(row.highlight, `${row.root} ${row.scale}`).toEqual(changed);
      }
    }
    expect(seen).toEqual(new Set(['dorian', 'phrygian', 'mixolydian', 'lydian']));
  });

  // Lesson 7: the b2 is the note one fret above the open low E string in E phrygian.
  it('puts the phrygian b2 one fret above the open low string', () => {
    const e = scaleNotes('E', 'phrygian');
    expect(e[1]).toBe('F');
    expect(midi(parseNote('F2')) - midi(parseNote('E2'))).toBe(1);
    expect(scaleDegreeLabels('phrygian')[1]).toBe('b2');
    expect(lesson('07').text).toMatch(/\bTab\b/);
  });
});
