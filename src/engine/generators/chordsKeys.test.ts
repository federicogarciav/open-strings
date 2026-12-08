import { describe, expect, it } from 'vitest';
import {
  MAJOR_KEY_TONICS,
  MINOR_KEY_TONICS,
  TUNINGS,
  TUNING_IDS,
  chordForNumeral,
  chordNotes,
  chroma,
  keyScale,
  keySignature,
  noteAt,
  octaveShape,
  powerChordShape,
  relativeKey,
  type ChordQuality,
  type FretPos,
  type Key,
  type KeyMode,
  type PitchClass,
} from '../../theory';
import { createRng } from '../rng';
import { GENERATORS, generateQuestion, resolveParams } from './registry';
import type { ChoiceQuestion, Question, SpellChordQuestion, TapQuestion } from './types';

const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);
const LEVELS = [1, 2, 3, 4, 5] as const;
const tunings = TUNING_IDS.map((id) => [id, TUNINGS[id]] as const);
const key = (p: FretPos) => `${p.string}:${p.fret}`;

function parseKey(text: string): Key {
  const m = /^(\S+) (major|minor)$/.exec(text);
  if (!m) throw new Error(`not a key: "${text}"`);
  return { tonic: m[1] as PitchClass, mode: m[2] as KeyMode };
}
const spellChord = (q: Question): SpellChordQuestion => {
  if (q.type !== 'spellChord') throw new Error(q.type);
  return q;
};
const keyQ = (q: Question): ChoiceQuestion => {
  if (q.type !== 'keyQuestion') throw new Error(q.type);
  return q;
};
const place = (q: Question): TapQuestion => {
  if (q.type !== 'placeShape') throw new Error(q.type);
  return q;
};
const right = (q: ChoiceQuestion) => q.payload.options[q.answer]!;

describe('chords and keys ladder (section 9: Chords and keys, Power chords)', () => {
  it('spellChord goes major triads, minor and diminished, chords in keys, minor keys, 7ths', () => {
    const d = GENERATORS.spellChord.defaults;
    expect(d(1).qualities).toEqual(['maj']);
    expect(d(2).qualities).toEqual(['min', 'dim']);
    expect(d(3).qualities).toEqual(['maj', 'min', 'dim']);
    expect(d(4).qualities).toEqual(['maj', 'min', 'dim']);
    expect(d(5).qualities).toEqual(['maj7', 'min7', '7', 'm7b5']);
  });

  it('keyQuestion goes C-area majors, more kinds, every major, minor keys, then 7ths and borrowed', () => {
    const d = GENERATORS.keyQuestion.defaults;
    expect(d(1)).toMatchObject({
      kinds: ['chordOf'],
      modes: ['major'],
      sevenths: false,
      borrowed: false,
    });
    expect(d(2)).toMatchObject({ modes: ['major'] });
    expect(d(3)).toMatchObject({ modes: ['major'], tonics: [...MAJOR_KEY_TONICS] });
    expect(d(4)).toMatchObject({ modes: ['minor'] });
    expect(d(5)).toMatchObject({ modes: ['major', 'minor'], sevenths: true, borrowed: true });
  });

  it('placeShape goes root on 6, root on 5, mixed, then the whole neck', () => {
    const d = GENERATORS.placeShape.defaults;
    expect(d(1)).toMatchObject({ shape: 'power', rootStrings: [6] });
    expect(d(2)).toMatchObject({ shape: 'power', rootStrings: [5] });
    expect(d(3)).toMatchObject({ shape: 'power', rootStrings: [6, 5] });
    expect(d(4)).toMatchObject({ rootStrings: [6, 5, 4] });
    expect(d(5)).toMatchObject({ rootStrings: [6, 5, 4], frets: [0, 15] });
  });
});

describe('spellChord', () => {
  it.each(tunings)('in %s, the answer is the chord as theory spells it', (_, t) => {
    for (const seed of SEEDS) {
      for (const level of LEVELS) {
        const q = spellChord(generateQuestion('spellChord', {}, t, createRng(seed), level));
        const [, root, quality] = q.id.split(':') as [string, PitchClass, ChordQuality];
        expect(GENERATORS.spellChord.defaults(level).qualities).toContain(quality);
        expect(q.answer).toEqual(chordNotes(root, quality));
        for (const pc of q.answer) expect(q.payload.chips).toContain(pc);
        const wrong = q.payload.chips.filter((c) => !q.answer.includes(c));
        expect(wrong).toHaveLength(GENERATORS.spellChord.defaults(level).distractors!);
        // A wrong chip never sounds like a chord tone: "A#" can't be marked wrong in Bb major.
        for (const c of wrong) expect(q.answer.map(chroma)).not.toContain(chroma(c));
      }
    }
  });

  it('pins A minor and offers the major third as a trap', () => {
    const q = spellChord(
      generateQuestion(
        'spellChord',
        { roots: ['A'], qualities: ['min'], distractors: 1 },
        TUNINGS.standard,
        createRng(1),
        2,
      ),
    );
    expect(q.prompt).toBe('Pick the notes of A minor.');
    expect(q.answer).toEqual(['A', 'C', 'E']);
    expect(q.sound).toEqual({ notes: ['A3', 'C4', 'E4'], mode: 'chord' });
  });

  it('spells a power chord as root and fifth', () => {
    const q = spellChord(
      generateQuestion(
        'spellChord',
        { roots: ['E'], qualities: ['5'], distractors: 0 },
        TUNINGS.dropD,
        createRng(1),
        1,
      ),
    );
    expect(q.prompt).toBe('Pick the notes of E5 power chord.');
    expect([...q.payload.chips].sort()).toEqual(['B', 'E']);
  });
});

describe('keyQuestion', () => {
  it.each(tunings)('in %s, every kind of key question has the answer theory gives', (_, t) => {
    const kinds = new Set<string>();
    for (const seed of SEEDS) {
      for (const level of LEVELS) {
        const q = keyQ(generateQuestion('keyQuestion', {}, t, createRng(seed), level));
        expect(new Set(q.payload.options).size).toBe(q.payload.options.length);
        expect(q.payload.options.length).toBeGreaterThanOrEqual(3);
        let m: RegExpExecArray | null;
        if ((m = /^What is the (\S+) chord in (\S+ (?:major|minor))\?$/.exec(q.prompt))) {
          kinds.add('chordOf');
          const k = parseKey(m[2]!);
          expect(right(q)).toBe(chordForNumeral(k, m[1]!).symbol);
          expect(q.srsItemId).toBe(`key:${k.tonic}${k.mode === 'minor' ? 'm' : ''}:${m[1]}`);
        } else if ((m = /^In (\S+ (?:major|minor)), which numeral is (\S+)\?$/.exec(q.prompt))) {
          kinds.add('numeralOf');
          const k = parseKey(m[1]!);
          expect(chordForNumeral(k, right(q)).symbol).toBe(m[2]);
        } else if (
          (m = /^Which (major|minor) key has (no sharps or flats|(\d) (sharps?|flats?))\?$/.exec(
            q.prompt,
          ))
        ) {
          kinds.add('signature');
          const k = parseKey(right(q));
          expect(k.mode).toBe(m[1]);
          const sig = keySignature(k);
          expect(sig.count).toBe(m[3] ? Number(m[3]) : 0);
          if (m[4]) expect(sig.type).toBe(m[4].startsWith('sharp') ? 'sharps' : 'flats');
          for (const o of q.payload.options) {
            if (o !== right(q)) expect(keySignature(parseKey(o))).not.toEqual(sig);
          }
        } else if (
          (m = /^What is the relative (major|minor) of (\S+ (?:major|minor))\?$/.exec(q.prompt))
        ) {
          kinds.add('relative');
          expect(parseKey(right(q))).toEqual(relativeKey(parseKey(m[2]!)));
        } else {
          throw new Error(`unexpected prompt "${q.prompt}"`);
        }
      }
    }
    expect([...kinds].sort()).toEqual(['chordOf', 'numeralOf', 'relative', 'signature']);
  });

  it('pins "IV in G" to C, and asks borrowed chords at level 5', () => {
    const q = keyQ(
      generateQuestion(
        'keyQuestion',
        { kinds: ['chordOf'], tonics: ['G'] },
        TUNINGS.standard,
        createRng(1),
        1,
      ),
    );
    const prompts = new Map<string, string>();
    for (let seed = 1; seed < 400; seed++) {
      const x = keyQ(
        generateQuestion(
          'keyQuestion',
          { kinds: ['chordOf'], tonics: ['G'] },
          TUNINGS.standard,
          createRng(seed),
          1,
        ),
      );
      prompts.set(x.prompt, right(x));
    }
    expect(prompts.get('What is the IV chord in G major?')).toBe('C');
    expect(prompts.get('What is the vii° chord in G major?')).toBe('F#dim');
    expect(q.sound!.mode).toBe('chord');

    const borrowed = new Set<string>();
    for (let seed = 1; seed < 400; seed++) {
      const x = keyQ(
        generateQuestion(
          'keyQuestion',
          { kinds: ['chordOf'], modes: ['major'], tonics: ['C'] },
          TUNINGS.standard,
          createRng(seed),
          5,
        ),
      );
      borrowed.add(`${/the (\S+) chord/.exec(x.prompt)![1]}=${right(x)}`);
    }
    expect(borrowed).toContain('bVI=Ab');
    expect(borrowed).toContain('bVII=Bb');
    expect(borrowed).toContain('V7=G7');
  });
});

describe('keyFromNotes', () => {
  it.each(tunings)('in %s, the right key holds every note and no other option does', (_, t) => {
    for (const seed of SEEDS) {
      for (const level of LEVELS) {
        const q = keyQ(generateQuestion('keyFromNotes', {}, t, createRng(seed), level));
        expect(q.prompt).toBe('Which key has all of these notes?');
        const notes = q.payload.notes!;
        const answerKey = parseKey(right(q));
        for (const n of notes) expect(keyScale(answerKey)).toContain(n);
        for (const o of q.payload.options) {
          if (o === right(q)) continue;
          const scale = keyScale(parseKey(o)).map(chroma);
          expect(notes.some((n) => !scale.includes(chroma(n)))).toBe(true);
          expect(parseKey(o).mode).toBe(answerKey.mode);
        }
        expect(q.payload.options).toHaveLength(4);
        expect(new Set(q.payload.options.map((o) => chroma(parseKey(o).tonic))).size).toBe(4);
      }
    }
  });

  it('uses 6 notes of a common major key at level 1 and minor keys at level 4', () => {
    for (const seed of SEEDS) {
      const q1 = keyQ(generateQuestion('keyFromNotes', {}, TUNINGS.standard, createRng(seed), 1));
      expect(q1.payload.notes).toHaveLength(6);
      expect(['C', 'G', 'D', 'A', 'E', 'F', 'Bb']).toContain(parseKey(right(q1)).tonic);
      const q4 = keyQ(generateQuestion('keyFromNotes', {}, TUNINGS.standard, createRng(seed), 4));
      expect(parseKey(right(q4)).mode).toBe('minor');
      expect(MINOR_KEY_TONICS).toContain(parseKey(right(q4)).tonic);
    }
  });
});

describe('placeShape', () => {
  it.each(tunings)('in %s, every drawn root with a shape on the neck counts', (_, t) => {
    for (const seed of SEEDS) {
      for (const level of LEVELS) {
        const q = place(generateQuestion('placeShape', {}, t, createRng(seed), level));
        const { rootStrings, frets } = GENERATORS.placeShape.defaults(level) as {
          rootStrings: number[];
          frets: [number, number];
        };
        const root = /^Tap the root of (\S+)5 on /.exec(q.prompt)![1] as PitchClass;
        expect(q.payload.mode).toBe('any');
        expect(q.answer.length).toBeGreaterThan(0);
        q.answer.forEach((pos, i) => {
          expect(rootStrings).toContain(pos.string);
          expect(chroma(noteAt(t, pos).pc)).toBe(chroma(root));
          const theory = powerChordShape(root, pos.string, t, { minFret: pos.fret });
          expect(theory[0]!.fret).toBe(pos.fret);
          const shape = q.payload.shapes![i]!;
          expect(shape.map(key)).toEqual(theory.map(key));
          expect(shape.map((m) => m.degree)).toEqual(['1', '5', '1']);
          // The root sits on the drawn board; the rest of the shape may run past it.
          expect(pos.fret).toBeGreaterThanOrEqual(frets[0]);
          expect(pos.fret).toBeLessThanOrEqual(frets[1]);
          for (const m of shape) expect(m.fret).toBeLessThanOrEqual(24);
        });
        // Every root drawn on the asked strings that has a shape on the neck counts.
        for (const string of rootStrings) {
          for (let fret = frets[0]; fret <= frets[1]; fret++) {
            if (chroma(noteAt(t, { string, fret }).pc) !== chroma(root)) continue;
            const theory = powerChordShape(root, string, t, { minFret: fret });
            if (theory[0]!.fret === fret && theory.every((n) => n.fret <= 24)) {
              expect(q.answer).toContainEqual({ string, fret });
            }
          }
        }
      }
    }
  });

  it('takes a root near the top of the window even when its shape runs past it', () => {
    const q = place(
      generateQuestion(
        'placeShape',
        { roots: ['E'], rootStrings: [6], frets: [0, 12] },
        TUNINGS.standard,
        createRng(1),
        1,
      ),
    );
    expect(q.answer.map(key)).toEqual(['6:0', '6:12']);
    expect(q.payload.shapes![1]!.map(key)).toEqual(['6:12', '5:14', '4:14']);
    expect(q.payload.board.fretRange).toEqual([0, 12]);
  });

  it('in drop D the root-6 power chord is one finger across three strings', () => {
    const q = place(
      generateQuestion(
        'placeShape',
        { roots: ['D'], rootStrings: [6], frets: [0, 12] },
        TUNINGS.dropD,
        createRng(1),
        1,
      ),
    );
    expect(q.prompt).toBe('Tap the root of D5 on string 6.');
    expect(q.answer.map(key)).toEqual(['6:0', '6:12']);
    expect(q.payload.shapes![0]!.map(key)).toEqual(['6:0', '5:0', '4:0']);
  });

  it('places an octave shape with the B-string shift', () => {
    const q = place(
      generateQuestion(
        'placeShape',
        { shape: 'octave', roots: ['A'], rootStrings: [4], frets: [0, 12] },
        TUNINGS.standard,
        createRng(1),
        1,
      ),
    );
    expect(q.prompt).toBe('Tap a low A on string 4 for an octave shape.');
    expect(q.answer.map(key)).toEqual(['4:7']);
    expect(q.payload.shapes![0]!.map(key)).toEqual(
      octaveShape('A', 4, TUNINGS.standard, 7).map(key),
    );
    expect(q.payload.shapes![0]!.map(key)).toEqual(['4:7', '2:10']);
  });
});

describe('multipleChoice (authored, from content)', () => {
  const params = {
    prompt: 'Why does the octave shape shift on the B string?',
    options: ['The B string is tuned a 3rd above G, not a 4th', 'Frets get smaller', "It doesn't"],
    answer: 0,
  };

  it('keeps the prompt and the right option, and shuffles the order by seed', () => {
    const orders = new Set<string>();
    for (const seed of SEEDS) {
      const q = generateQuestion('multipleChoice', params, TUNINGS.standard, createRng(seed), 1);
      if (q.type !== 'multipleChoice') throw new Error(q.type);
      expect(q.prompt).toBe(params.prompt);
      expect(q.payload.options[q.answer]).toBe(params.options[0]);
      expect([...q.payload.options].sort()).toEqual([...params.options].sort());
      orders.add(q.payload.options.join('|'));
      // The id tells the orders apart, like every other generated question.
      expect(q.id).toBe(`multipleChoice:${params.prompt}:${q.payload.options.join('|')}`);
    }
    expect(orders.size).toBeGreaterThan(1);
  });

  it.each([
    ['no prompt', { options: ['a', 'b'], answer: 0 }],
    ['one option', { prompt: 'Q', options: ['a'], answer: 0 }],
    ['an answer past the options', { prompt: 'Q', options: ['a', 'b'], answer: 2 }],
    ['a duplicate option', { prompt: 'Q', options: ['a', 'a'], answer: 0 }],
  ])('rejects %s', (_, bad) => {
    expect(() =>
      generateQuestion('multipleChoice', bad, TUNINGS.standard, createRng(1), 1),
    ).toThrow();
  });

  it('is the same at every difficulty', () => {
    for (const level of LEVELS) expect(GENERATORS.multipleChoice.defaults(level)).toEqual({});
  });
});

describe('chord and key generators refuse what theory cannot spell', () => {
  it('spellChord skips chords that need a triple sharp or a double flat', () => {
    // B# aug needs F###: theory refuses it. Ab dim is Ab Cb Ebb: spellable, but not for a drill.
    for (const [root, quality] of [
      ['B#', 'aug'],
      ['Ab', 'dim'],
    ]) {
      expect(() =>
        generateQuestion(
          'spellChord',
          { roots: [root], qualities: [quality] },
          TUNINGS.standard,
          createRng(1),
          1,
        ),
      ).toThrow(/No chord/);
    }
    const q = spellChord(
      generateQuestion(
        'spellChord',
        { roots: ['Ab', 'C'], qualities: ['dim'] },
        TUNINGS.standard,
        createRng(1),
        1,
      ),
    );
    expect(q.answer).toEqual(['C', 'Eb', 'Gb']);
  });

  it('keyQuestion and keyFromNotes refuse tonics with no key signature', () => {
    for (const id of ['keyQuestion', 'keyFromNotes'] as const) {
      expect(() =>
        generateQuestion(
          id,
          { modes: ['major'], tonics: ['G#'] },
          TUNINGS.standard,
          createRng(1),
          3,
        ),
      ).toThrow(/No key/);
    }
  });

  it('keyFromNotes with only three notes still has one right option', () => {
    for (const seed of SEEDS) {
      const q = keyQ(
        generateQuestion('keyFromNotes', { notes: [3, 3] }, TUNINGS.standard, createRng(seed), 5),
      );
      expect(q.payload.notes).toHaveLength(3);
      expect(q.payload.options).toHaveLength(4);
    }
  });
});

describe('keyQuestion numerals (F12.2: a key item asks about its own chord)', () => {
  const chordKinds = { kinds: ['chordOf', 'numeralOf'] } as const;

  it.each([
    ['major', 'G', 'IV', {}],
    ['minor', 'E', 'iv', {}],
    ['major', 'D', 'V7', { sevenths: true }],
    ['minor', 'A', 'VII7', { sevenths: true }],
    ['major', 'C', 'bVI', { borrowed: true }],
  ] as const)('asks only about %s %s %s when numerals name it', (mode, tonic, numeral, extra) => {
    for (const seed of SEEDS) {
      const q = keyQ(
        generateQuestion(
          'keyQuestion',
          { ...chordKinds, modes: [mode], tonics: [tonic], numerals: [numeral], ...extra },
          TUNINGS.standard,
          createRng(seed),
          3,
        ),
      );
      expect(q.srsItemId).toBe(`key:${tonic}${mode === 'minor' ? 'm' : ''}:${numeral}`);
      const chord = chordForNumeral({ tonic, mode }, numeral);
      expect(right(q)).toBe(q.prompt.includes('which numeral') ? numeral : chord.symbol);
    }
  });

  it('still offers the other chords of the key as wrong answers', () => {
    const q = keyQ(
      generateQuestion(
        'keyQuestion',
        { kinds: ['chordOf'], modes: ['major'], tonics: ['G'], numerals: ['IV'] },
        TUNINGS.standard,
        createRng(1),
        3,
      ),
    );
    expect(q.payload.options).toHaveLength(4);
    expect(new Set(q.payload.options).size).toBe(4);
  });

  it('draws the same questions as before when numerals is left out', () => {
    for (const seed of SEEDS) {
      const params = { kinds: ['chordOf', 'numeralOf'], sevenths: true, borrowed: true };
      const without = generateQuestion('keyQuestion', params, TUNINGS.standard, createRng(seed), 5);
      const all = generateQuestion(
        'keyQuestion',
        { ...params, numerals: undefined },
        TUNINGS.standard,
        createRng(seed),
        5,
      );
      expect(all).toEqual(without);
    }
    // Recorded from the generator before F12 added numerals: same seeds, same questions.
    const BEFORE = [
      ['In C major, which numeral is Bm7b5?', 'viiø7', 'Imaj7 viiø7 V7 IVmaj7'],
      ['In Bb major, which numeral is F?', 'V', 'I bVI vii° V'],
      ['In C major, which numeral is C?', 'I', 'vii° bVII vi I'],
      ['In Bb major, which numeral is Bb?', 'I', 'I bVI bVII vii°'],
      ['In F minor, which numeral is Cm?', 'v', 'ii° VII iv v'],
      ['In C major, which numeral is Dm7?', 'ii7', 'viiø7 IVmaj7 iii7 ii7'],
      ['What is the V7 chord in G major?', 'D7', 'Em7 Gmaj7 D7 F#m7b5'],
      ['What is the v chord in D minor?', 'Am', 'Edim Dm Bb Am'],
      ['What is the VI chord in B minor?', 'G', 'G A D Bm'],
      ['In F# minor, which numeral is Dmaj7?', 'VImaj7', 'iiø7 VImaj7 v7 iv7'],
    ];
    const params = { kinds: ['chordOf', 'numeralOf'], sevenths: true, borrowed: true };
    const now = BEFORE.map((_, i) => {
      const q = keyQ(
        generateQuestion('keyQuestion', params, TUNINGS.standard, createRng(i + 1), 5),
      );
      return [q.prompt, right(q), q.payload.options.join(' ')];
    });
    expect(now).toEqual(BEFORE);
  });

  it('refuses numerals no chord family of the key has', () => {
    expect(() =>
      generateQuestion(
        'keyQuestion',
        { ...chordKinds, modes: ['major'], tonics: ['G'], numerals: ['V7'], sevenths: false },
        TUNINGS.standard,
        createRng(1),
        3,
      ),
    ).toThrow(/No chord in G major has the numerals V7/);
  });

  it('takes a list of numerals, never an empty one', () => {
    expect(resolveParams('keyQuestion', { numerals: ['IV', 'V'] }, 3)).toMatchObject({
      numerals: ['IV', 'V'],
    });
    expect(() => resolveParams('keyQuestion', { numerals: [] }, 3)).toThrow();
  });
});

describe('placeShape item ids (F12.2)', () => {
  it.each(tunings)('names the shape, its root and the tuning (%s)', (id, tuning) => {
    for (const seed of SEEDS) {
      for (const shape of ['power', 'octave'] as const) {
        const q = place(generateQuestion('placeShape', { shape }, tuning, createRng(seed), 3));
        const root = q.payload.reveal[0]!.name;
        expect(q.srsItemId).toBe(`shape:${id}:${shape}:${root}`);
      }
    }
  });
});
