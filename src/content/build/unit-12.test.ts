import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildQuestions, createRng, type Question } from '../../engine';
import { srsKind } from '../../engine/lessonRecord';
import {
  TUNINGS,
  borrowedChords,
  chordNotes,
  chroma,
  diatonicTriads,
  noteAt,
  scaleDegreeLabels,
  scaleNotes,
  type ChordQuality,
  type PitchClass,
  type ScaleId,
} from '../../theory';
import { lessonSchema, unitSchema } from '../schema';
import { parseYaml, splitFrontmatter } from './frontmatter';

// docs/PLAN.md C12: unit 12 as the syllabus (section 9) and the writing style guide (section 8) ask.

const DIR = 'content/units/12-composing';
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
  [...text.matchAll(/<Card title="([^"]+)">([\s\S]*?)<\/Card>/g)].map((m) => ({
    title: m[1]!,
    body: m[2]!,
  }));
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

/** The props written on a diagram tag: root="A", scale="naturalMinor", highlight={['1', '3']}. */
function propsOf(tag: string) {
  const text = (k: string) => new RegExp(`${k}="([^"]+)"`).exec(tag)?.[1];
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
    highlight: list('highlight'),
    notes: list('notes') as PitchClass[] | undefined,
  };
}
const tags = (card: string, name: string) =>
  [...card.matchAll(new RegExp(`<${name}\\s[^>]*\\/>`, 'g'))].map((m) => propsOf(m[0]));

/** The notes a tab plays, in the order they are played (left to right across the six lines). */
function tabNotes(card: string): PitchClass[] {
  const text =
    /<Tab\s+text=\{?`([^`]+)`/.exec(card)?.[1] ?? /<Tab\s+text="([^"]+)"/.exec(card)?.[1];
  if (!text) throw new Error('No tab in this card');
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '');
  return lines
    .flatMap((line, i) =>
      [...line.matchAll(/\d+/g)]
        // The string's letter and bar come first; only digits after the bar are frets.
        .filter((m) => m.index > line.indexOf('|'))
        .map((m) => ({
          col: m.index,
          pc: noteAt(STANDARD, { string: i + 1, fret: Number(m[0]) }).pc,
        })),
    )
    .sort((a, b) => a.col - b.col)
    .map((n) => n.pc);
}

describe('unit 12: composing toolkit', () => {
  it('is unit 12, with the five lessons of the syllabus in order', () => {
    const unit = unitSchema.parse(parseYaml(readFileSync(`${DIR}/unit.yaml`, 'utf8'), 'unit.yaml'));
    expect(unit).toMatchObject({ id: 'u12', order: 12, title: 'Composing toolkit' });
    expect(lessons().map((l) => [l.meta.order, l.meta.title])).toEqual([
      [1, 'Build a progression'],
      [2, 'Borrowed chords'],
      [3, 'Riff from a scale'],
      [4, 'Chord tones'],
      [5, 'Capstone'],
    ]);
    expect(new Set(lessons().map((l) => l.meta.unit))).toEqual(new Set(['u12']));
    expect(unit.checkpointLessonId).toBe(lessons()[4]!.meta.id);
  });

  it('has 3 to 6 cards a lesson', () => {
    for (const l of lessons()) {
      expect(l.cards, l.name).toBeGreaterThanOrEqual(3);
      expect(l.cards, l.name).toBeLessThanOrEqual(6);
    }
  });

  it('pins standard tuning on every lesson', () => {
    expect(new Set(lessons().map((l) => l.meta.tuning))).toEqual(new Set(['standard']));
  });

  it('asks 5 to 10 questions a lesson and 15 at the capstone, at least 60% on the neck', () => {
    for (const { name, meta } of lessons()) {
      const questions = buildQuestions(meta.quiz, TUNINGS[meta.tuning!], createRng(1));
      if (meta.title === 'Capstone') expect(questions, name).toHaveLength(15);
      else {
        expect(questions.length, name).toBeGreaterThanOrEqual(5);
        expect(questions.length, name).toBeLessThanOrEqual(10);
      }
      const onTheNeck = questions.filter((q) => boardOf(q) !== undefined).length;
      expect(onTheNeck / questions.length, name).toBeGreaterThanOrEqual(0.6);
    }
  });

  it('asks what the syllabus lists for each lesson', () => {
    // 12.1 names the chords of a key.
    expect(params('01', 'keyQuestion').length).toBeGreaterThan(0);
    for (const p of params('01', 'keyQuestion')) expect(p).toMatchObject({ modes: ['major'] });
    // 12.2 asks about bVI and bVII only, in major keys.
    expect(params('02', 'keyQuestion')[0]).toMatchObject({
      borrowed: true,
      modes: ['major'],
      numerals: ['bVI', 'bVII'],
    });
    // 12.3 fills the gaps in a riff's scale.
    expect(params('03', 'completeScale').length).toBeGreaterThan(0);
    // 12.4 finds the chord tones, one note at a time.
    const notes = params('04', 'findNote').map((p) => p.note);
    expect(notes.length).toBeGreaterThanOrEqual(3);
    expect(notes.every((n) => typeof n === 'string')).toBe(true);
    // 12.5 mixes everything the unit taught.
    expect(new Set(generators('05').map((s) => s.generator))).toEqual(
      new Set([
        'spellScale',
        'spellChord',
        'keyQuestion',
        'keyFromNotes',
        'completeScale',
        'findNote',
        'placeShape',
      ]),
    );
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

  // Lesson 2: bVI and bVII are the chords on the b6 and b7 of the parallel minor.
  it('builds the borrowed chords from the parallel minor, as src/theory does', () => {
    const [bVI, bVII] = borrowedChords('C');
    expect([bVI!.numeral, bVII!.numeral]).toEqual(['bVI', 'bVII']);
    const minor = scaleNotes('C', 'naturalMinor');
    const labels = scaleDegreeLabels('naturalMinor');
    expect(bVI!.notes[0]).toBe(minor[labels.indexOf('b6')]);
    expect(bVII!.notes[0]).toBe(minor[labels.indexOf('b7')]);
    const text = lesson('02').text;
    expect(text).toContain(bVI!.symbol);
    expect(text).toContain(bVII!.symbol);
    expect(text).toContain(bVI!.notes.join(' '));
    expect(text).toContain(bVII!.notes.join(' '));
    // Neither chord is in C major.
    const inKey = diatonicTriads({ tonic: 'C', mode: 'major' }).map((t) => t.symbol);
    expect(inKey).not.toContain(bVI!.symbol);
    expect(inKey).not.toContain(bVII!.symbol);
    const rows = cardsOf(text).flatMap((c) => tags(c.body, 'DegreeRow'));
    expect(rows.some((r) => r.scale === 'naturalMinor' && r.highlight?.join() === 'b6,b7')).toBe(
      true,
    );
  });

  // Lesson 3: every fret in a riff's tab is a note of the scale its card names.
  it('writes riffs whose notes all belong to the scale they are named for', () => {
    let riffs = 0;
    for (const card of cardsOf(lesson('03').text)) {
      const named = /^Riff in ([A-G][#b]?) (minor pentatonic|blues)$/.exec(card.title);
      if (!named) continue;
      riffs++;
      const root = named[1] as PitchClass;
      const scale: ScaleId = named[2] === 'blues' ? 'blues' : 'minorPent';
      const scaleSounds = new Set(scaleNotes(root, scale).map(chroma));
      const played = tabNotes(card.body);
      expect(played.length, card.title).toBeGreaterThan(3);
      for (const pc of played)
        expect(scaleSounds.has(chroma(pc)), `${card.title}: ${pc}`).toBe(true);
      // The riff ends on the root, which is what makes it sound finished.
      expect(chroma(played.at(-1)!), card.title).toBe(chroma(root));
    }
    expect(riffs).toBeGreaterThanOrEqual(2);
  });

  // Lesson 4: the notes a card marks are the notes of one chord.
  it('marks chord tones that are the notes of a real chord', () => {
    const chords: ChordQuality[] = ['maj', 'min', '7'];
    let marked = 0;
    for (const card of cardsOf(lesson('04').text)) {
      for (const board of tags(card.body, 'Fretboard')) {
        if (!board.notes) continue;
        marked++;
        const wanted = [...new Set(board.notes.map(chroma))].sort((a, b) => a - b);
        // The marked notes must be exactly one chord's notes, not a subset of it.
        const some = chords.some((q) => {
          const full = [...new Set(chordNotes(board.root, q).map(chroma))].sort((a, b) => a - b);
          return full.join() === wanted.join();
        });
        expect(some, `${card.title}: ${board.notes.join(' ')}`).toBe(true);
        expect(board.notes.map(chroma), card.title).toContain(chroma(board.root));
      }
      // A row that picks out 1, 3 and 5 names those notes on the card.
      for (const row of tags(card.body, 'DegreeRow')) {
        if (!row.highlight) continue;
        const labels = scaleDegreeLabels(row.scale);
        const notes = scaleNotes(row.root, row.scale);
        const named = row.highlight.map((h) => notes[labels.indexOf(h)]!).join(' ');
        expect(card.body, `${card.title}: ${named}`).toContain(named);
      }
    }
    expect(marked).toBeGreaterThan(0);
  });

  // Lesson 5 sketches a song in A minor: i-VI-III-VII, with the solo in A minor pentatonic.
  it('sketches the song from src/theory: the key, the chords and the solo scale', () => {
    const triads = diatonicTriads({ tonic: 'A', mode: 'minor' });
    const pick = (n: string) => triads.find((t) => t.numeral === n)!.symbol;
    const text = lesson('05').text;
    expect(text).toContain([pick('i'), pick('VI'), pick('III'), pick('VII')].join(' '));
    expect(text).toContain('i-VI-III-VII');
    expect(text).toContain(scaleNotes('A', 'naturalMinor').join(' '));
    expect(text).toContain(scaleNotes('A', 'minorPent').join(' '));
  });
});
