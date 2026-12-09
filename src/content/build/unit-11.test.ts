import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildQuestions, createRng, type Question } from '../../engine';
import { srsKind } from '../../engine/lessonRecord';
import {
  TUNINGS,
  chordNotes,
  chordShape,
  chroma,
  formatNote,
  midi,
  noteAt,
  parseNote,
  type ChordQuality,
  type PitchClass,
} from '../../theory';
import { lessonSchema, unitSchema } from '../schema';
import { parseYaml, splitFrontmatter } from './frontmatter';

// docs/PLAN.md C11: unit 11 as the syllabus (section 9) and the writing style guide (section 8) ask.

const DIR = 'content/units/11-rich-chords';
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
const boardOf = (q: Question) => ('board' in q.payload ? q.payload.board : undefined);

const generators = (n: string) =>
  lesson(n).meta.quiz.flatMap((s) => (s.type === 'generated' ? [s] : []));
const params = (n: string, generator: string) =>
  generators(n)
    .filter((s) => s.generator === generator)
    .map((s) => s.params as Record<string, unknown>);
const qualitiesAsked = (n: string) =>
  new Set(params(n, 'spellChord').flatMap((p) => p.qualities as ChordQuality[]));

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

/** The props written on a diagram tag: root="A", quality="sus2", rootString={5}. */
function propsOf(tag: string) {
  const text = (k: string) => new RegExp(`${k}="([^"]+)"`).exec(tag)?.[1];
  const num = (k: string) => {
    const v = new RegExp(`${k}=\\{(\\d+)\\}`).exec(tag)?.[1];
    return v === undefined ? undefined : Number(v);
  };
  return {
    root: text('root') as PitchClass,
    quality: text('quality') as ChordQuality,
    rootString: num('rootString') as 5 | 6 | undefined,
  };
}
const chordsIn = (card: string) =>
  [...card.matchAll(/<ChordBox\s[^>]*\/>/g)].map((m) => propsOf(m[0]));

/** The note name src/theory spells for a chord, as lessons write it ("A C# E"). */
const spelled = (root: PitchClass, q: ChordQuality) => chordNotes(root, q).join(' ');

describe('unit 11: richer chords and alternate tunings', () => {
  it('is unit 11, with the six lessons of the syllabus in order', () => {
    const unit = unitSchema.parse(parseYaml(readFileSync(`${DIR}/unit.yaml`, 'utf8'), 'unit.yaml'));
    expect(unit).toMatchObject({
      id: 'u11',
      order: 11,
      title: 'Richer chords and alternate tunings',
    });
    expect(lessons().map((l) => [l.meta.order, l.meta.title])).toEqual([
      [1, 'Sus2 and sus4'],
      [2, 'Seventh chords'],
      [3, 'add9 and ringing open strings'],
      [4, 'FACGCE: why it rings'],
      [5, 'Shapes in FACGCE'],
      [6, 'Checkpoint'],
    ]);
    expect(new Set(lessons().map((l) => l.meta.unit))).toEqual(new Set(['u11']));
    expect(unit.checkpointLessonId).toBe(lessons()[5]!.meta.id);
  });

  it('has 3 to 6 cards a lesson, and a single card on the checkpoint', () => {
    for (const l of lessons().slice(0, -1)) {
      expect(l.cards, l.name).toBeGreaterThanOrEqual(3);
      expect(l.cards, l.name).toBeLessThanOrEqual(6);
    }
    expect(lessons().at(-1)!.cards).toBe(1);
  });

  it('asks the chord lessons in standard tuning and the FACGCE lessons in FACGCE', () => {
    expect(lessons().map((l) => l.meta.tuning)).toEqual([
      'standard',
      'standard',
      'standard',
      'facgce',
      'facgce',
      'facgce',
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
    // 11.1 spells sus2 and sus4, 11.2 the three sevenths, 11.3 add9.
    expect(qualitiesAsked('01')).toEqual(new Set(['sus2', 'sus4']));
    expect(qualitiesAsked('02')).toEqual(new Set(['maj7', 'min7', '7']));
    expect(qualitiesAsked('03')).toEqual(new Set(['add9']));
    // 11.4 names notes in FACGCE, 11.5 finds them and places shapes.
    expect(generators('04').map((s) => s.generator)).toContain('nameNote');
    expect(generators('05').map((s) => s.generator)).toEqual(
      expect.arrayContaining(['findNote', 'placeShape']),
    );
    // The checkpoint mixes the whole unit.
    expect(new Set(generators('06').map((s) => s.generator))).toEqual(
      new Set(['spellChord', 'nameNote', 'findNote', 'placeShape']),
    );
    expect(qualitiesAsked('06')).toEqual(new Set(['sus2', 'sus4', 'maj7', 'min7', '7', 'add9']));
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

  // <PlayButton> plays what is typed, so a chord it plays is checked against the ChordBox beside it.
  it('plays the chord each card draws', () => {
    let played = 0;
    for (const { name, text } of lessons()) {
      for (const card of cardsOf(text)) {
        const button = /<PlayButton\s+notes=\{\[([^\]]+)\]\}/.exec(card);
        const [chord] = chordsIn(card);
        if (!button || !chord) continue;
        played++;
        const notes = button[1]!.split(',').map((n) => parseNote(n.trim().replaceAll("'", '')));
        expect(
          [...new Set(notes.map((n) => chroma(n.pc)))].sort((a, b) => a - b),
          `${name}: ${chord.root} ${chord.quality}`,
        ).toEqual(
          [...new Set(chordNotes(chord.root, chord.quality).map(chroma))].sort((a, b) => a - b),
        );
      }
    }
    expect(played).toBeGreaterThan(0);
  });

  it('spells every chord a card draws as src/theory does', () => {
    let drawn = 0;
    for (const { name, text } of lessons()) {
      for (const card of cardsOf(text)) {
        for (const c of chordsIn(card)) {
          drawn++;
          expect(card, `${name}: ${c.root} ${c.quality}`).toContain(spelled(c.root, c.quality));
        }
      }
    }
    expect(drawn).toBeGreaterThan(0);
  });

  // The chord shapes the lessons draw come from src/theory, and their open strings are the point.
  it('draws sus, seventh and add9 shapes that sound the notes of their chord', () => {
    for (const { name, text } of lessons()) {
      for (const c of cardsOf(text).flatMap(chordsIn)) {
        const notes = chordShape(
          c.root,
          c.quality,
          c.rootString ?? (c.quality === 'sus2' ? 5 : 6),
          TUNINGS.standard,
        );
        const sounded = new Set(notes.map((n) => chroma(n.note.pc)));
        for (const pc of chordNotes(c.root, c.quality)) {
          expect(sounded.has(chroma(pc)), `${name}: ${c.root} ${c.quality} lacks ${pc}`).toBe(true);
        }
      }
    }
  });

  it('teaches the open A shapes with open strings in them', () => {
    const open = (root: PitchClass, q: ChordQuality, s: 5 | 6) =>
      chordShape(root, q, s, TUNINGS.standard).filter((n) => n.fret === 0).length;
    expect(open('A', 'sus2', 5)).toBeGreaterThanOrEqual(3);
    // Aadd9 rings the open A and the open high E, as its card says.
    expect(open('A', 'add9', 5)).toBe(2);
    expect(open('E', 'add9', 6)).toBeGreaterThanOrEqual(2);
    const text = lesson('03').text;
    expect(text).toMatch(/open/i);
  });

  // Lesson 4: the open strings of FACGCE spell a Fmaj7(add9) chord.
  it('shows that the open strings of FACGCE are F A C G C E, an Fmaj7 with a 9th', () => {
    const open = TUNINGS.facgce.strings.map((n) => n.pc);
    expect(open).toEqual(['F', 'A', 'C', 'G', 'C', 'E']);
    const sounds = new Set(open.map(chroma));
    const wanted = new Set([...chordNotes('F', 'maj7'), 'G' as PitchClass].map(chroma));
    expect(sounds).toEqual(wanted);
    const text = lesson('04').text;
    expect(text).toContain('F A C G C E');
    expect(text).toMatch(/Fmaj7\(add9\)/);
  });

  // Lesson 4's last card: one finger across all six strings at fret 2.
  it('names the notes of FACGCE with a barre at fret 2', () => {
    const barre = [1, 2, 3, 4, 5, 6]
      .map((s) => noteAt(TUNINGS.facgce, { string: 7 - s, fret: 2 }).pc)
      .join(' ');
    expect(barre).toBe('G B D A D F#');
    expect(lesson('04').text).toContain(barre);
  });

  // Lesson 5: strings 4, 3 and 2 are C G C, so one finger across them is a power chord at any fret.
  it('has a power chord for one finger across strings 4, 3 and 2', () => {
    const t = TUNINGS.facgce;
    for (const fret of [0, 2, 5, 7]) {
      const [root, fifth, octave] = [4, 3, 2].map((s) => noteAt(t, { string: s, fret }));
      expect(midi(fifth!) - midi(root!)).toBe(7);
      expect(midi(octave!) - midi(root!)).toBe(12);
    }
    expect(formatNote(noteAt(t, { string: 4, fret: 2 }))).toBe('D3');
    expect(lesson('05').text).toMatch(/<PowerChord\b/);
  });
});
