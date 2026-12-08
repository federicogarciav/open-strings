import { describe, expect, it } from 'vitest';
import {
  INTERVAL_NAMES,
  TUNINGS,
  TUNING_IDS,
  formatNote,
  intervalLongName,
  interval,
  midiAt,
  noteAt,
  transposeBy,
  type FretPos,
  type Note,
  type Tuning,
} from '../../theory';
import { createRng } from '../rng';
import { GENERATORS, generateQuestion } from './registry';
import type { ChoiceQuestion, Question, TapQuestion } from './types';

const SEEDS = Array.from({ length: 25 }, (_, i) => i + 1);
const tunings = TUNING_IDS.map((id) => [id, TUNINGS[id]] as const);
const key = (p: FretPos) => `${p.string}:${p.fret}`;
const LONG_TO_NAME = new Map(INTERVAL_NAMES.map((n) => [intervalLongName(n), n]));

const build = (q: Question): TapQuestion => {
  if (q.type !== 'buildInterval') throw new Error(q.type);
  return q;
};
const name = (q: Question): ChoiceQuestion => {
  if (q.type !== 'nameInterval') throw new Error(q.type);
  return q;
};
/** "Tap a major 3rd above this C." -> M3; "a whole step" -> M2; "an octave" -> P8. */
function askedInterval(prompt: string): string {
  const m = /^Tap (?:a|an) (.+) above this \S+\.$/.exec(prompt);
  if (!m) throw new Error(`unexpected prompt "${prompt}"`);
  const words = m[1]!;
  if (words === 'half step') return 'm2';
  if (words === 'whole step') return 'M2';
  const found = LONG_TO_NAME.get(words);
  if (!found) throw new Error(`unknown interval "${words}"`);
  return found;
}
const crosses = (root: FretPos, target: FretPos) => root.string >= 3 && target.string <= 2;

/** The B string shift that `crossing` is about: strings 3 to 2 a major 3rd apart (not FACGCE). */
const shifts = (t: Tuning) =>
  midiAt(t, { string: 2, fret: 0 }) - midiAt(t, { string: 3, fret: 0 }) === 4;

describe('interval difficulty ladder (section 9: Intervals)', () => {
  it.each(['buildInterval', 'nameInterval'] as const)('%s defaults per level', (id) => {
    const d = GENERATORS[id].defaults;
    expect(d(1)).toMatchObject({ intervals: ['m2', 'M2'], crossing: 'avoid' });
    expect(d(2)).toMatchObject({ intervals: ['P4', 'P5', 'P8'], crossing: 'avoid' });
    expect(d(3)).toMatchObject({ intervals: ['m3', 'M3', 'm6', 'M6'], crossing: 'avoid' });
    expect(d(4)).toMatchObject({ crossing: 'avoid' });
    expect(d(5)).toMatchObject({ crossing: 'only' });
    for (const level of [4, 5] as const) {
      expect(d(level).intervals).toHaveLength(12);
      // One name per sound: the tritone is A4 only, so naming it from the neck has one answer.
      expect(d(level).intervals).not.toContain('d5');
    }
  });
});

describe('buildInterval', () => {
  it.each(tunings)('in %s, every answer is the asked interval above the root', (_, t) => {
    for (const seed of SEEDS) {
      for (const level of [1, 2, 3, 4, 5] as const) {
        const q = build(generateQuestion('buildInterval', {}, t, createRng(seed), level));
        const [root] = q.payload.board.shown;
        expect(root!.degree).toBe('1');
        const iv = askedInterval(q.prompt);
        expect(GENERATORS.buildInterval.defaults(level).intervals).toContain(iv);
        expect(q.payload.mode).toBe('any');
        expect(q.answer.length).toBeGreaterThan(0);
        // Every drawn cell with the target pitch counts: the prompt names no string.
        const { strings, fretRange } = q.payload.board;
        const pitch = midiAt(t, root!) + interval(iv).semitones;
        const everywhere = strings.flatMap((string) =>
          Array.from({ length: fretRange[1] - fretRange[0] + 1 }, (_, i) => ({
            string,
            fret: fretRange[0] + i,
          })).filter((p) => midiAt(t, p) === pitch),
        );
        expect(q.answer.map(key).sort()).toEqual(everywhere.map(key).sort());
        // The root was picked for a nearby shape (same string or up to 2 strings up), crossing
        // the B string only at level 5 (in a tuning that has the shift).
        expect(
          q.answer.some(
            (target) =>
              root!.string - target.string >= 0 &&
              root!.string - target.string <= 2 &&
              (!shifts(t) || crosses(root!, target) === (level === 5)),
          ),
        ).toBe(true);
        expect(q.srsItemId).toBe(`interval:${iv}`);
      }
    }
  });

  it('shifts one fret on the B string: a major 3rd is one fret back on D-G, same fret on G-B', () => {
    const params = { intervals: ['M3'], crossing: 'any', frets: [5, 5] };
    const gb = build(
      generateQuestion(
        'buildInterval',
        { ...params, strings: [3, 2] },
        TUNINGS.standard,
        createRng(1),
        3,
      ),
    );
    expect(key(gb.payload.board.shown[0]!)).toBe('3:5');
    expect(gb.answer.map(key)).toEqual(['2:5']);

    const dg = build(
      generateQuestion(
        'buildInterval',
        { ...params, strings: [4, 3], frets: [4, 5] },
        TUNINGS.standard,
        createRng(1),
        3,
      ),
    );
    expect(key(dg.payload.board.shown[0]!)).toBe('4:5');
    expect(dg.answer.map(key)).toEqual(['3:4']);
  });

  it('reveals the target with its degree label and plays root then target', () => {
    const q = build(
      generateQuestion(
        'buildInterval',
        { intervals: ['M3'], crossing: 'any', strings: [3, 2], frets: [5, 5] },
        TUNINGS.standard,
        createRng(1),
        3,
      ),
    );
    expect(q.prompt).toBe('Tap a major 3rd above this C.');
    expect(q.payload.reveal).toEqual([{ string: 2, fret: 5, degree: '3', name: 'E' }]);
    expect(q.sound).toEqual({ notes: ['C4', 'E4'], mode: 'arp' });
  });

  it('accepts the right pitch on any string: a whole step above open high E', () => {
    const q = build(
      generateQuestion(
        'buildInterval',
        { intervals: ['M2'], strings: [1, 2, 3], frets: [0, 12] },
        TUNINGS.standard,
        createRng(1),
        1,
      ),
    );
    const root = q.payload.board.shown[0]!;
    const pitch = midiAt(TUNINGS.standard, root) + 2;
    const all = [1, 2, 3].flatMap((string) =>
      Array.from({ length: 13 }, (_, fret) => ({ string, fret })).filter(
        (p) => midiAt(TUNINGS.standard, p) === pitch,
      ),
    );
    expect(all.length).toBeGreaterThan(1);
    expect(q.answer.map(key).sort()).toEqual(all.map(key).sort());
    expect(q.payload.reveal.map(key).sort()).toEqual(all.map(key).sort());
  });

  it.each([
    // [interval, string, frets, prompt, target name, sound]
    ['m2', 6, [4, 5], 'Tap a half step above this G#.', 'A', ['G#2', 'A2']],
    ['M3', 5, [4, 8], 'Tap a major 3rd above this Db.', 'F', ['Db3', 'F3']],
  ] as const)(
    'names the root so the %s target is plain (no Bbb or E#)',
    (iv, string, frets, prompt, target, sound) => {
      const q = build(
        generateQuestion(
          'buildInterval',
          { intervals: [iv], strings: [string], frets, crossing: 'any' },
          TUNINGS.standard,
          createRng(1),
          1,
        ),
      );
      expect(q.prompt).toBe(prompt);
      expect(q.payload.reveal.map((m) => m.name)).toEqual([target]);
      expect(q.sound).toEqual({ notes: sound, mode: 'arp' });
    },
  );

  it('says half step and whole step at level 1', () => {
    const prompts = SEEDS.map(
      (seed) => generateQuestion('buildInterval', {}, TUNINGS.standard, createRng(seed), 1).prompt,
    );
    expect(prompts.some((p) => p.startsWith('Tap a half step above'))).toBe(true);
    expect(prompts.some((p) => p.startsWith('Tap a whole step above'))).toBe(true);
  });

  it('refuses a window with no room for the interval', () => {
    expect(() =>
      generateQuestion(
        'buildInterval',
        { intervals: ['P8'], strings: [1], frets: [0, 5] },
        TUNINGS.standard,
        createRng(1),
        1,
      ),
    ).toThrow(/interval/);
  });
});

describe('nameInterval', () => {
  it.each(tunings)('in %s, the right option names the distance between the two dots', (_, t) => {
    for (const seed of SEEDS) {
      for (const level of [1, 3, 4, 5] as const) {
        const q = name(generateQuestion('nameInterval', {}, t, createRng(seed), level));
        const [root, target] = q.payload.board!.shown;
        expect(root!.degree).toBe('1');
        expect(target!.degree).toBeUndefined();
        expect(q.payload.board!.labels).toBe('none');
        const right = LONG_TO_NAME.get(q.payload.options[q.answer]!)!;
        expect(midiAt(t, target!) - midiAt(t, root!)).toBe(interval(right).semitones);
        if (shifts(t)) expect(crosses(root!, target!)).toBe(level === 5);
        const semis = q.payload.options.map((o) => interval(LONG_TO_NAME.get(o)!).semitones);
        expect(new Set(semis).size).toBe(q.payload.options.length);
        expect(q.payload.options).toHaveLength(4);
        // The root is named as the dot's own pitch, spelled so the interval above it reads plainly
        // whenever one of the dot's spellings allows it.
        const named = /^What interval is it from (\S+) up to the other note\?$/.exec(q.prompt)?.[1];
        const spellings = (['sharps', 'flats'] as const).map((accidentals) =>
          noteAt(t, root!, { accidentals }),
        );
        const dot = spellings.find((n) => n.pc === named);
        expect(dot, q.prompt).toBeDefined();
        const odd = (n: Note) => /^(?:[A-G](?:##|bb)|E#|B#|Fb|Cb)$/.test(transposeBy(n, right).pc);
        if (spellings.some((n) => !odd(n))) expect(odd(dot!), q.prompt).toBe(false);
        // Where both spellings read plainly, the neck's own name stands.
        if (spellings.every((n) => !odd(n))) expect(named, q.prompt).toBe(noteAt(t, root!).pc);
        expect(q.sound!.notes).toEqual([formatNote(dot!), formatNote(transposeBy(dot!, right))]);
      }
    }
  });

  it('fills the options from other intervals when the level has only two', () => {
    const q = name(generateQuestion('nameInterval', {}, TUNINGS.standard, createRng(3), 1));
    expect(q.payload.options).toHaveLength(4);
    const levelOne = q.payload.options.filter((o) => ['minor 2nd', 'major 2nd'].includes(o));
    expect(levelOne).toHaveLength(2);
  });

  it('fills the options with the tritone only as the augmented 4th, the name lessons teach', () => {
    const params = { intervals: ['P4', 'P5'], crossing: 'any' };
    const offered = new Set(
      Array.from({ length: 100 }, (_, seed) =>
        name(generateQuestion('nameInterval', params, TUNINGS.standard, createRng(seed), 1)),
      ).flatMap((q) => q.payload.options),
    );
    expect(offered).toContain('augmented 4th');
    expect(offered).not.toContain('diminished 5th');
  });

  it.each([
    // [interval, string, frets, root name, sound]
    ['m2', 6, [4, 5], 'G#', ['G#2', 'A2']],
    ['M3', 5, [4, 8], 'Db', ['Db3', 'F3']],
  ] as const)(
    'names the root so the %s target is plain (no Bbb or E#)',
    (iv, string, frets, root, sound) => {
      const q = name(
        generateQuestion(
          'nameInterval',
          { intervals: [iv], strings: [string], frets, crossing: 'any' },
          TUNINGS.standard,
          createRng(1),
          1,
        ),
      );
      expect(q.prompt).toBe(`What interval is it from ${root} up to the other note?`);
      expect(q.sound).toEqual({ notes: sound, mode: 'arp' });
    },
  );
});

// A lesson teaches one shape ("next string, two frets higher"): stringsUp asks only where it fits.
describe('stringsUp', () => {
  const window = { strings: [1, 2, 3, 4, 5, 6], frets: [0, 5], crossing: 'avoid' };

  it.each([
    ['m2', 0],
    ['P5', 1],
    ['P5', 2],
  ] as const)('only asks a %s from roots with a spot %i strings up', (iv, up) => {
    const params = { ...window, intervals: [iv], stringsUp: [up] };
    for (const seed of SEEDS) {
      const tap = build(
        generateQuestion('buildInterval', params, TUNINGS.standard, createRng(seed), 1),
      );
      const root = tap.payload.board.shown[0]!;
      expect(tap.answer.map((p) => root.string - p.string)).toContain(up);
      const choice = name(
        generateQuestion('nameInterval', params, TUNINGS.standard, createRng(seed), 1),
      );
      const [from, to] = choice.payload.board!.shown;
      expect(from!.string - to!.string).toBe(up);
    }
  });

  it('refuses a window where no root has such a spot', () => {
    expect(() =>
      generateQuestion(
        'buildInterval',
        { ...window, intervals: ['P8'], stringsUp: [0] },
        TUNINGS.standard,
        createRng(1),
        1,
      ),
    ).toThrow(/No interval fits/);
  });

  it.each([[[3]], [[]], [[-1]]])('refuses stringsUp %j', (stringsUp) => {
    expect(() =>
      generateQuestion(
        'buildInterval',
        { ...window, intervals: ['P5'], stringsUp },
        TUNINGS.standard,
        createRng(1),
        1,
      ),
    ).toThrow(/stringsUp/);
  });
});

describe('crossing follows the tuning (F14.1)', () => {
  // A 4th from string 3 up to string 2: the B string shift in standard and drop D, a plain 4th
  // in FACGCE (G to C), so there is nothing to avoid.
  const params = { intervals: ['P4'], strings: [3, 2], frets: [0, 5], stringsUp: [1] };

  it.each(['standard', 'dropD'] as const)('avoids the G to B pair in %s', (id) => {
    expect(() =>
      generateQuestion(
        'buildInterval',
        { ...params, crossing: 'avoid' },
        TUNINGS[id],
        createRng(1),
        3,
      ),
    ).toThrow('No interval fits this window');
  });

  it('ignores crossing in FACGCE, which has no B string shift', () => {
    const q = build(
      generateQuestion(
        'buildInterval',
        { ...params, crossing: 'avoid' },
        TUNINGS.facgce,
        createRng(1),
        3,
      ),
    );
    expect(q.payload.board.shown[0]!.string).toBe(3);
    expect(q.answer.some((p) => p.string === 2)).toBe(true);
  });
});
