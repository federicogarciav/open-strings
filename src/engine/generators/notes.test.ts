import { describe, expect, it } from 'vitest';
import {
  TUNINGS,
  TUNING_IDS,
  chroma,
  formatNote,
  isPitchClass,
  midiAt,
  noteAt,
  positionsOf,
  type FretPos,
  type PitchClass,
} from '../../theory';
import { createRng } from '../rng';
import { GENERATORS, generateQuestion } from './registry';
import type { ChoiceQuestion, Difficulty, Question, TapQuestion } from './types';

const ALL_STRINGS = [1, 2, 3, 4, 5, 6];
const NATURALS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const SEEDS = Array.from({ length: 25 }, (_, i) => i + 1);
const tunings = TUNING_IDS.map((id) => [id, TUNINGS[id]] as const);
const key = (p: FretPos) => `${p.string}:${p.fret}`;
const sortPos = (ps: FretPos[]) => [...ps].sort((a, b) => b.string - a.string || a.fret - b.fret);

const tap = (q: Question): TapQuestion => {
  if (q.type !== 'findNote') throw new Error(`expected findNote, got ${q.type}`);
  return q;
};
const choice = (q: Question): ChoiceQuestion => {
  if (q.type !== 'nameNote' && q.type !== 'multipleChoice') throw new Error(q.type);
  return q;
};
const pcIn = (q: Question, pattern: RegExp): PitchClass => {
  const match = pattern.exec(q.prompt);
  if (!match || !isPitchClass(match[1]!)) throw new Error(`no note in "${q.prompt}"`);
  return match[1];
};

describe('drill table difficulty ladder (section 9: Find the note / Name the note)', () => {
  it.each(['findNote', 'nameNote', 'findOctave'] as const)('%s defaults per level', (id) => {
    const d = GENERATORS[id].defaults;
    if (id !== 'findOctave') {
      expect(d(1)).toMatchObject({
        strings: ALL_STRINGS,
        oneString: true,
        frets: [0, 5],
        naturalsOnly: true,
      });
      expect(d(2)).toMatchObject({
        strings: ALL_STRINGS,
        oneString: true,
        frets: [0, 12],
        naturalsOnly: true,
      });
      expect(d(3)).toMatchObject({
        strings: ALL_STRINGS,
        oneString: false,
        frets: [0, 12],
        naturalsOnly: true,
      });
      expect(d(4)).toMatchObject({
        strings: ALL_STRINGS,
        oneString: false,
        frets: [0, 12],
        naturalsOnly: false,
      });
      expect(d(5)).toMatchObject({
        strings: ALL_STRINGS,
        oneString: false,
        frets: [0, 24],
        naturalsOnly: false,
        timeLimitMs: 5000,
      });
    }
    for (const level of [1, 2, 3, 4] as const) expect(d(level).timeLimitMs).toBeUndefined();
    expect(d(5).timeLimitMs).toBe(5000);
  });

  it('findOctave climbs from the octave shape on the low strings to the whole neck', () => {
    const d = GENERATORS.findOctave.defaults;
    expect(d(1)).toMatchObject({ strings: [4, 5, 6], frets: [0, 7], naturalsOnly: true });
    expect(d(2)).toMatchObject({ strings: [4, 5, 6], frets: [0, 12], naturalsOnly: true });
    expect(d(3)).toMatchObject({ strings: ALL_STRINGS, frets: [0, 12], naturalsOnly: true });
    expect(d(4)).toMatchObject({ strings: ALL_STRINGS, frets: [0, 12], naturalsOnly: false });
    expect(d(5)).toMatchObject({ strings: ALL_STRINGS, frets: [0, 24], naturalsOnly: false });
  });

  it.each([1, 2] as Difficulty[])(
    'level %i findNote asks about one string, frets in range',
    (d) => {
      for (const seed of SEEDS) {
        const q = tap(generateQuestion('findNote', {}, TUNINGS.standard, createRng(seed), d));
        expect(q.payload.board.strings).toHaveLength(1);
        expect(q.payload.board.fretRange).toEqual(d === 1 ? [0, 5] : [0, 12]);
      }
    },
  );

  it('level 3 findNote asks about every string, level 5 the whole neck against the clock', () => {
    const q3 = tap(generateQuestion('findNote', {}, TUNINGS.standard, createRng(1), 3));
    expect(q3.payload.board.strings).toEqual(ALL_STRINGS);
    const q5 = tap(generateQuestion('findNote', {}, TUNINGS.standard, createRng(1), 5));
    expect(q5.payload.board.fretRange).toEqual([0, 24]);
    expect(q5.timeLimitMs).toBe(5000);
  });

  it('levels 1 to 3 only use natural notes; level 4 reaches sharps and flats', () => {
    const accidentals = new Set<string>();
    for (const seed of SEEDS) {
      for (const d of [1, 2, 3] as const) {
        const q = generateQuestion('nameNote', {}, TUNINGS.standard, createRng(seed), d);
        expect(NATURALS).toContain(choice(q).payload.options[choice(q).answer]);
      }
      const q4 = choice(generateQuestion('nameNote', {}, TUNINGS.standard, createRng(seed), 4));
      accidentals.add(q4.payload.options[q4.answer]!);
    }
    expect([...accidentals].some((pc) => pc.length > 1)).toBe(true);
  });
});

describe('findNote', () => {
  it.each(tunings)('in %s, the only note on the open low string is that string', (id, t) => {
    const q = tap(
      generateQuestion('findNote', { strings: [6], frets: [0, 0] }, t, createRng(1), 1),
    );
    const open = { standard: 'E', dropD: 'D', facgce: 'F' }[id];
    expect(q.prompt).toBe(`Tap every ${open} on string 6, frets 0–0.`);
    expect(q.answer).toEqual([{ string: 6, fret: 0 }]);
    expect(q.payload.mode).toBe('all');
    expect(q.payload.board).toMatchObject({
      tuning: id,
      strings: [6],
      fretRange: [0, 0],
      shown: [],
    });
  });

  it.each(tunings)('in %s, answers every position of the note on the strings asked', (_, t) => {
    for (const seed of SEEDS) {
      const params = { strings: [5, 6], frets: [0, 12], naturalsOnly: false, oneString: false };
      const q = tap(generateQuestion('findNote', params, t, createRng(seed), 4));
      const pc = pcIn(q, /^Tap every (\S+) on strings 6 and 5, frets 0–12\.$/);
      const expected = positionsOf(pc, t, [0, 12]).filter((p) => p.string >= 5);
      expect(sortPos(q.answer)).toEqual(sortPos(expected));
      expect(q.answer.length).toBeGreaterThan(0);
      expect(q.payload.reveal.map(key)).toEqual(q.answer.map(key));
      for (const m of q.payload.reveal) expect(m.name).toBe(pc);
    }
  });

  it('says "every string" when it asks about all six', () => {
    const q = generateQuestion('findNote', {}, TUNINGS.standard, createRng(3), 3);
    expect(q.prompt).toMatch(/^Tap every [A-G] on every string, frets 0–12\.$/);
  });

  it('spells sharps or flats as the accidentals param asks', () => {
    const spelled = (accidentals: string) =>
      SEEDS.map((seed) =>
        pcIn(
          generateQuestion('findNote', { accidentals }, TUNINGS.standard, createRng(seed), 4),
          /^Tap every (\S+) /,
        ),
      );
    expect(spelled('sharps').some((pc) => pc.includes('#'))).toBe(true);
    expect(spelled('sharps').some((pc) => pc.includes('b'))).toBe(false);
    expect(spelled('flats').some((pc) => pc.includes('b'))).toBe(true);
    expect(spelled('flats').some((pc) => pc.includes('#'))).toBe(false);
  });

  it('plays the lowest answer note', () => {
    const q = tap(
      generateQuestion('findNote', { strings: [6], frets: [0, 0] }, TUNINGS.dropD, createRng(1), 1),
    );
    expect(q.sound).toEqual({ notes: ['D2'], mode: 'arp' });
  });
});

describe('nameNote', () => {
  it.each(tunings)('in %s, names the open low string', (id, t) => {
    const q = choice(
      generateQuestion('nameNote', { strings: [6], frets: [0, 0] }, t, createRng(2), 1),
    );
    const open = { standard: 'E', dropD: 'D', facgce: 'F' }[id];
    expect(q.type).toBe('nameNote');
    expect(q.prompt).toBe('Which note is this?');
    expect(q.payload.options[q.answer]).toBe(open);
    expect(q.payload.board).toMatchObject({
      tuning: id,
      strings: [6],
      fretRange: [0, 0],
      shown: [{ string: 6, fret: 0 }],
      labels: 'none',
    });
    expect(q.srsItemId).toBe(`note:${id}:s6f0`);
    expect(q.sound).toEqual({
      notes: [formatNote(noteAt(t, { string: 6, fret: 0 }))],
      mode: 'arp',
    });
  });

  it.each(tunings)('in %s, offers 4 different notes, one of them right', (_, t) => {
    for (const seed of SEEDS) {
      const q = choice(generateQuestion('nameNote', {}, t, createRng(seed), 4));
      const { options, board } = q.payload;
      expect(options).toHaveLength(4);
      expect(new Set(options.map((o) => chroma(o as PitchClass))).size).toBe(4);
      const pos = board!.shown[0]!;
      expect(chroma(options[q.answer] as PitchClass)).toBe(chroma(noteAt(t, pos).pc));
      expect(board!.shown[0]!.name).toBeUndefined();
      expect(board!.shown[0]!.degree).toBeUndefined();
    }
  });

  it('keeps every option natural when naturalsOnly is on', () => {
    for (const seed of SEEDS) {
      const q = choice(
        generateQuestion('nameNote', { naturalsOnly: true }, TUNINGS.facgce, createRng(seed), 4),
      );
      for (const o of q.payload.options) expect(NATURALS).toContain(o);
    }
  });
});

describe('findOctave', () => {
  it.each(tunings)('in %s, answers every spot one octave away on the strings asked', (_, t) => {
    for (const seed of SEEDS) {
      for (const d of [1, 3, 5] as const) {
        const q = tap(generateQuestion('findOctave', {}, t, createRng(seed), d));
        expect(q.type).toBe('findNote');
        const [shown] = q.payload.board.shown;
        expect(q.payload.board.shown).toHaveLength(1);
        expect(shown!.degree).toBe('1');
        const pc = shown!.name!;
        expect(chroma(noteAt(t, shown!).pc)).toBe(chroma(pc));
        // Level 1 keeps to the low strings, and the prompt says so: no octave left unasked.
        const where = d === 1 ? ', on strings 6, 5 and 4' : '';
        expect(q.prompt).toBe(`Tap every ${pc} one octave above or below this one${where}.`);
        const base = midiAt(t, shown!);
        const { strings, fretRange } = q.payload.board;
        const expected = positionsOf(pc, t, fretRange).filter(
          (p) => strings.includes(p.string) && Math.abs(midiAt(t, p) - base) === 12,
        );
        expect(expected.length).toBeGreaterThan(0);
        expect(sortPos(q.answer)).toEqual(sortPos(expected));
      }
    }
  });

  it('in standard, low E open has its octave two strings up, two frets over', () => {
    const q = tap(
      generateQuestion(
        'findOctave',
        { strings: [4, 6], frets: [0, 2] },
        TUNINGS.standard,
        createRng(1),
        1,
      ),
    );
    // Only E2 (s6 f0) and E3 (s4 f2) have an octave in this window.
    const pair = [key(q.payload.board.shown[0]!), key(q.answer[0]!)].sort();
    expect(pair).toEqual(['4:2', '6:0']);
    expect(q.answer).toHaveLength(1);
  });

  it('plays the shown note, then its octaves', () => {
    const q = tap(
      generateQuestion(
        'findOctave',
        { strings: [4, 6], frets: [0, 2] },
        TUNINGS.standard,
        createRng(1),
        1,
      ),
    );
    expect([...q.sound!.notes].sort()).toEqual(['E2', 'E3']);
  });

  it('refuses a window with no octave in it', () => {
    expect(() =>
      generateQuestion(
        'findOctave',
        { strings: [6], frets: [0, 5] },
        TUNINGS.standard,
        createRng(1),
        1,
      ),
    ).toThrow(/octave/);
  });
});

describe('findNote and nameNote on an impossible window', () => {
  it('refuses a window with no natural notes', () => {
    // Standard string 6, fret 2 is F#: nothing natural there.
    for (const id of ['findNote', 'nameNote'] as const) {
      expect(() =>
        generateQuestion(
          id,
          { strings: [6], frets: [2, 2], naturalsOnly: true },
          TUNINGS.standard,
          createRng(1),
          1,
        ),
      ).toThrow(/no note/i);
    }
  });
});

describe('findNote on every string of an empty window', () => {
  it('refuses when no string has a natural note, asking about all strings at once', () => {
    expect(() =>
      generateQuestion(
        'findNote',
        { strings: [6], frets: [2, 2], naturalsOnly: true, oneString: false },
        TUNINGS.standard,
        createRng(1),
        3,
      ),
    ).toThrow(/no note/i);
  });
});
