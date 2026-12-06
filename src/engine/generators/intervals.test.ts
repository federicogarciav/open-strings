import { describe, expect, it } from 'vitest';
import {
  INTERVAL_NAMES,
  TUNINGS,
  TUNING_IDS,
  intervalLongName,
  interval,
  midiAt,
  noteAt,
  type FretPos,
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
        // the B string only at level 5.
        expect(
          q.answer.some(
            (target) =>
              root!.string - target.string >= 0 &&
              root!.string - target.string <= 2 &&
              crosses(root!, target) === (level === 5),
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
        expect(crosses(root!, target!)).toBe(level === 5);
        const semis = q.payload.options.map((o) => interval(LONG_TO_NAME.get(o)!).semitones);
        expect(new Set(semis).size).toBe(q.payload.options.length);
        expect(q.payload.options).toHaveLength(4);
        expect(q.prompt).toBe(
          `What interval is it from ${noteAt(t, root!).pc} up to the other note?`,
        );
      }
    }
  });

  it('fills the options from other intervals when the level has only two', () => {
    const q = name(generateQuestion('nameInterval', {}, TUNINGS.standard, createRng(3), 1));
    expect(q.payload.options).toHaveLength(4);
    const levelOne = q.payload.options.filter((o) => ['minor 2nd', 'major 2nd'].includes(o));
    expect(levelOne).toHaveLength(2);
  });
});
