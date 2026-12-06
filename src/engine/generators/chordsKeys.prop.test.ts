import { fc, test } from '@fast-check/vitest';
import { expect } from 'vitest';
import {
  CHORD_QUALITIES,
  MAJOR_KEY_TONICS,
  MINOR_KEY_TONICS,
  TUNINGS,
  TUNING_IDS,
  chordForNumeral,
  chordNotes,
  chroma,
  keyScale,
  keySignature,
  midiAt,
  noteAt,
  powerChordShape,
  octaveShape,
  relativeKey,
  type Key,
  type KeyMode,
  type PitchClass,
} from '../../theory';
import { createRng } from '../rng';
import { generateQuestion } from './registry';
import type { Difficulty, Question } from './types';

const tuning = fc.constantFrom(...TUNING_IDS).map((id) => TUNINGS[id]);
const seed = fc.integer();
const difficulty = fc.constantFrom<Difficulty>(1, 2, 3, 4, 5);
const everyday: PitchClass[] = [
  'C',
  'C#',
  'Db',
  'D',
  'Eb',
  'E',
  'F',
  'F#',
  'Gb',
  'G',
  'Ab',
  'A',
  'Bb',
  'B',
];
const roots = fc.subarray(everyday, { minLength: 1 });
const modes = fc.subarray<KeyMode>(['major', 'minor'], { minLength: 1 });
const tonics = fc.subarray([...new Set([...MAJOR_KEY_TONICS, ...MINOR_KEY_TONICS])], {
  minLength: 1,
});

function parseKey(text: string): Key {
  const [tonic, mode] = text.split(' ') as [PitchClass, KeyMode];
  return { tonic, mode };
}

/** Generates, or returns null when the generator refused with a reason. */
function tryGenerate(...args: Parameters<typeof generateQuestion>): Question | null {
  try {
    return generateQuestion(...args);
  } catch (e) {
    expect(String(e)).toMatch(/^Error: No /);
    return null;
  }
}

test.prop([modes, tonics, fc.integer({ min: 3, max: 7 }), seed, difficulty])(
  'keyFromNotes never returns a key missing a given note, and every other option misses one',
  (ms, ts, n, s, d) => {
    const q = tryGenerate(
      'keyFromNotes',
      { modes: ms, tonics: ts, notes: [n, n] },
      TUNINGS.standard,
      createRng(s),
      d,
    );
    if (!q || q.type !== 'keyQuestion') return;
    const notes = q.payload.notes!;
    expect(notes).toHaveLength(n);
    expect(q.payload.options).toHaveLength(4);
    const right = parseKey(q.payload.options[q.answer]!);
    expect(ms).toContain(right.mode);
    expect(ts).toContain(right.tonic);
    const scale = keyScale(right);
    for (const note of notes) expect(scale).toContain(note);
    for (const [i, o] of q.payload.options.entries()) {
      if (i === q.answer) continue;
      const other = keyScale(parseKey(o)).map(chroma);
      expect(notes.some((note) => !other.includes(chroma(note)))).toBe(true);
    }
  },
);

test.prop([
  roots,
  fc.subarray([...CHORD_QUALITIES], { minLength: 1 }),
  fc.integer({ min: 0, max: 4 }),
  seed,
  difficulty,
])(
  'spellChord answers the chord theory spells, from the roots and qualities asked',
  (rs, qs, distractors, s, d) => {
    const q = tryGenerate(
      'spellChord',
      { roots: rs, qualities: qs, distractors },
      TUNINGS.standard,
      createRng(s),
      d,
    );
    if (!q || q.type !== 'spellChord') return;
    const [, root, quality] = q.id.split(':') as [
      string,
      PitchClass,
      (typeof CHORD_QUALITIES)[number],
    ];
    expect(rs).toContain(root);
    expect(qs).toContain(quality);
    expect(q.answer).toEqual(chordNotes(root, quality));
    const wrong = q.payload.chips.filter((c) => !q.answer.includes(c));
    expect(wrong.length).toBeLessThanOrEqual(distractors);
    for (const c of wrong) expect(q.answer.map(chroma)).not.toContain(chroma(c));
  },
);

test.prop([
  tuning,
  fc.constantFrom('power', 'octave'),
  roots,
  fc.subarray([1, 2, 3, 4, 5, 6], { minLength: 1 }),
  fc
    .tuple(fc.integer({ min: 0, max: 24 }), fc.integer({ min: 0, max: 24 }))
    .map(([a, b]) => [Math.min(a, b), Math.max(a, b)] as [number, number]),
  seed,
  difficulty,
])(
  'placeShape: the answers are every drawn root with a shape on the neck',
  (t, shape, rs, strings, frets, s, d) => {
    const q = tryGenerate(
      'placeShape',
      { shape, roots: rs, rootStrings: strings, frets },
      t,
      createRng(s),
      d,
    );
    if (!q || q.type !== 'placeShape') return;
    const root = q.payload.reveal[0]!.name!;
    expect(rs).toContain(root);
    q.answer.forEach((pos, i) => {
      expect(strings).toContain(pos.string);
      expect(chroma(noteAt(t, pos).pc)).toBe(chroma(root));
      const theory =
        shape === 'power'
          ? powerChordShape(root, pos.string, t, { minFret: pos.fret })
          : octaveShape(root, pos.string, t, pos.fret);
      const drawn = q.payload.shapes![i]!;
      expect(drawn.map((m) => [m.string, m.fret])).toEqual(theory.map((m) => [m.string, m.fret]));
      expect(pos.fret).toBeGreaterThanOrEqual(frets[0]);
      expect(pos.fret).toBeLessThanOrEqual(frets[1]);
      for (const m of drawn) expect(m.fret).toBeLessThanOrEqual(24);
      // The shape's notes stack upward from the root.
      expect(midiAt(t, drawn[1]!)).toBeGreaterThan(midiAt(t, drawn[0]!));
    });
    // No drawn root with a shape on the neck is left out.
    for (const string of strings) {
      for (let fret = frets[0]; fret <= frets[1]; fret++) {
        if (chroma(noteAt(t, { string, fret }).pc) !== chroma(root)) continue;
        let theory;
        try {
          theory =
            shape === 'power'
              ? powerChordShape(root, string, t, { minFret: fret })
              : octaveShape(root, string, t, fret);
        } catch {
          continue; // no strings above for this shape
        }
        if (theory[0]!.fret === fret && theory.every((n) => n.fret <= 24)) {
          expect(q.answer).toContainEqual({ string, fret });
        }
      }
    }
  },
);

test.prop([modes, tonics, fc.boolean(), fc.boolean(), seed, difficulty])(
  'keyQuestion always offers distinct options with exactly one right one',
  (ms, ts, sevenths, borrowed, s, d) => {
    const q = tryGenerate(
      'keyQuestion',
      {
        modes: ms,
        tonics: ts,
        sevenths,
        borrowed,
        kinds: ['chordOf', 'numeralOf', 'signature', 'relative'],
      },
      TUNINGS.standard,
      createRng(s),
      d,
    );
    if (!q || q.type !== 'keyQuestion') return;
    const { options } = q.payload;
    expect(new Set(options).size).toBe(options.length);
    expect(q.answer).toBeGreaterThanOrEqual(0);
    expect(q.answer).toBeLessThan(options.length);
    const right = options[q.answer]!;
    const others = options.filter((o) => o !== right);
    const symbolOf = (k: Key, numeral: string) => {
      try {
        return chordForNumeral(k, numeral).symbol;
      } catch {
        return null; // not a numeral of this key
      }
    };
    // The right option is what theory gives, and no other option also fits.
    let m: RegExpExecArray | null;
    if ((m = /^What is the (\S+) chord in (\S+ (?:major|minor))\?$/.exec(q.prompt))) {
      expect(right).toBe(chordForNumeral(parseKey(m[2]!), m[1]!).symbol);
    } else if ((m = /^In (\S+ (?:major|minor)), which numeral is (\S+)\?$/.exec(q.prompt))) {
      const k = parseKey(m[1]!);
      expect(symbolOf(k, right)).toBe(m[2]);
      for (const o of others) expect(symbolOf(k, o)).not.toBe(m[2]);
    } else if (
      (m = /^Which (major|minor) key has (no sharps or flats|(\d) (sharps?|flats?))\?$/.exec(
        q.prompt,
      ))
    ) {
      const sig = keySignature(parseKey(right));
      expect(parseKey(right).mode).toBe(m[1]);
      expect(sig.count).toBe(m[3] ? Number(m[3]) : 0);
      if (m[4]) expect(sig.type).toBe(m[4].startsWith('sharp') ? 'sharps' : 'flats');
      for (const o of others) expect(keySignature(parseKey(o))).not.toEqual(sig);
    } else if (
      (m = /^What is the relative (major|minor) of (\S+ (?:major|minor))\?$/.exec(q.prompt))
    ) {
      expect(parseKey(right)).toEqual(relativeKey(parseKey(m[2]!)));
    } else {
      throw new Error(`unexpected prompt "${q.prompt}"`);
    }
  },
);
