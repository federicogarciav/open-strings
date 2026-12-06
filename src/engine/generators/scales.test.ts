import { describe, expect, it } from 'vitest';
import {
  TUNINGS,
  TUNING_IDS,
  chroma,
  degreeOf,
  noteAt,
  pentatonicBox,
  scaleDegreeLabels,
  scaleName,
  scaleNotes,
  SCALE_IDS,
  type FretPos,
  type PitchClass,
  type ScaleId,
} from '../../theory';
import { createRng } from '../rng';
import { GENERATORS, generateQuestion } from './registry';
import type { ChoiceQuestion, Question, SpellScaleQuestion, TapQuestion } from './types';

const SEEDS = Array.from({ length: 25 }, (_, i) => i + 1);
const tunings = TUNING_IDS.map((id) => [id, TUNINGS[id]] as const);
const key = (p: FretPos) => `${p.string}:${p.fret}`;
const NAME_TO_SCALE = new Map(SCALE_IDS.map((id) => [scaleName(id), id]));
const MODES: ScaleId[] = ['dorian', 'phrygian', 'lydian', 'mixolydian', 'locrian'];

const complete = (q: Question): TapQuestion => {
  if (q.type !== 'completeScale') throw new Error(q.type);
  return q;
};
const spell = (q: Question): SpellScaleQuestion => {
  if (q.type !== 'spellScale') throw new Error(q.type);
  return q;
};
const choice = (q: Question): ChoiceQuestion => {
  if (q.type !== 'multipleChoice') throw new Error(q.type);
  return q;
};
/** "A minor pentatonic, box 1: ..." or "G major, root on string 6: ..." -> root and scale. */
function rootAndScale(prompt: string): { root: PitchClass; scale: ScaleId } {
  const m = /^(?:In |Put the notes of )?([A-G](?:#|b)?) (.+?)(?:,| on string| in order)/.exec(
    prompt,
  );
  const scale = m && NAME_TO_SCALE.get(m[2]!);
  if (!scale) throw new Error(`unexpected prompt "${prompt}"`);
  return { root: m[1] as PitchClass, scale };
}

describe('scale pattern difficulty ladder (section 9: Scale patterns)', () => {
  it('completeScale goes major and minor pent box 1, major 2 shapes, pent boxes, minors, modes', () => {
    const d = GENERATORS.completeScale.defaults;
    expect(d(1)).toMatchObject({ scales: ['major', 'minorPent'], boxes: [1], rootStrings: [6] });
    expect(d(2)).toMatchObject({ scales: ['major'], rootStrings: [6, 5] });
    expect(d(3)).toMatchObject({ scales: ['minorPent', 'majorPent'], boxes: [1, 2, 3, 4, 5] });
    expect(d(4)).toMatchObject({ scales: ['naturalMinor', 'harmonicMinor'], rootStrings: [6, 5] });
    expect(d(5)).toMatchObject({ scales: MODES, rootStrings: [6, 5] });
  });

  it('spellScale and scaleDegree follow the same scale ladder', () => {
    for (const id of ['spellScale', 'scaleDegree'] as const) {
      const d = GENERATORS[id].defaults;
      expect(d(1).scales).toEqual(['major', 'minorPent']);
      expect(d(2).scales).toEqual(['major']);
      expect(d(3).scales).toEqual(['minorPent', 'majorPent']);
      expect(d(4).scales).toEqual(['naturalMinor', 'harmonicMinor']);
      expect(d(5).scales).toEqual(MODES);
    }
  });
});

describe('completeScale', () => {
  it.each(tunings)('in %s, shown and missing notes together make the scale shape', (_, t) => {
    for (const seed of SEEDS) {
      for (const level of [1, 2, 3, 4, 5] as const) {
        const q = complete(generateQuestion('completeScale', {}, t, createRng(seed), level));
        const { root, scale } = rootAndScale(q.prompt);
        expect(GENERATORS.completeScale.defaults(level).scales).toContain(scale);
        const { shown, fretRange } = q.payload.board;
        const all = [...shown, ...q.answer];
        expect(new Set(all.map(key)).size).toBe(all.length);
        for (const p of all) {
          const deg = degreeOf(noteAt(t, p), root, scale);
          expect(deg).not.toBeNull();
          expect(p.fret).toBeGreaterThanOrEqual(fretRange[0]);
          expect(p.fret).toBeLessThanOrEqual(fretRange[1]);
          expect(fretRange[1]).toBeLessThanOrEqual(15);
        }
        for (const m of [...shown, ...q.payload.reveal]) {
          expect(m.degree).toBe(degreeOf(noteAt(t, m), root, scale)!.label);
          expect(m.name).toBe(degreeOf(noteAt(t, m), root, scale)!.pc);
        }
        expect(shown.some((m) => m.degree === '1')).toBe(true);
        expect(q.payload.mode).toBe('all');
        expect(q.payload.board.labels).toBe('degrees');
        expect(q.prompt).toMatch(new RegExp(`tap the ${q.answer.length} missing notes\\.$`));
      }
    }
  });

  it('hides 2 notes of A minor pentatonic box 1 (frets 5 to 8 in standard)', () => {
    const q = complete(
      generateQuestion(
        'completeScale',
        { scales: ['minorPent'], roots: ['A'], boxes: [1], gaps: [2, 2] },
        TUNINGS.standard,
        createRng(4),
        1,
      ),
    );
    expect(q.prompt).toBe('A minor pentatonic, box 1: tap the 2 missing notes.');
    const box = pentatonicBox('A', 'minorPent', 1, TUNINGS.standard).map(key).sort();
    expect([...q.payload.board.shown, ...q.answer].map(key).sort()).toEqual(box);
    expect(q.answer).toHaveLength(2);
  });

  it('builds a one-string run and names the string', () => {
    for (const seed of SEEDS) {
      const q = complete(
        generateQuestion(
          'completeScale',
          { scales: ['major'], roots: ['G'], shape: 'string', strings: [3], frets: [0, 12] },
          TUNINGS.standard,
          createRng(seed),
          1,
        ),
      );
      expect(q.prompt).toMatch(/^G major on string 3: tap the \d missing notes\.$/);
      expect(q.payload.board.strings).toEqual([3]);
      const all = [...q.payload.board.shown, ...q.answer];
      for (const p of all) expect(p.string).toBe(3);
      // G major on the G string, frets 0 to 12: every scale note, octave included.
      expect(all.map((p) => p.fret).sort((a, b) => a - b)).toEqual([0, 2, 4, 5, 7, 9, 11, 12]);
    }
  });

  it('labels a root-on-5 shape in the prompt', () => {
    const q = complete(
      generateQuestion(
        'completeScale',
        { roots: ['C'], rootStrings: [5] },
        TUNINGS.standard,
        createRng(1),
        2,
      ),
    );
    expect(q.prompt).toMatch(/^C major, root on string 5: tap the \d missing notes\.$/);
  });

  it('refuses when no shape fits the frets', () => {
    expect(() =>
      generateQuestion(
        'completeScale',
        { scales: ['major'], roots: ['C'], rootStrings: [6], frets: [0, 3] },
        TUNINGS.standard,
        createRng(1),
        2,
      ),
    ).toThrow(/fits/);
  });
});

describe('spellScale', () => {
  it.each(tunings)('in %s, the answer is the scale spelled by theory', (_, t) => {
    for (const seed of SEEDS) {
      for (const level of [1, 2, 3, 4, 5] as const) {
        const q = spell(generateQuestion('spellScale', {}, t, createRng(seed), level));
        const { root, scale } = rootAndScale(q.prompt);
        expect(q.answer).toEqual(scaleNotes(root, scale));
        for (const pc of q.answer) expect(q.payload.chips).toContain(pc);
        const extra = q.payload.chips.length - q.answer.length;
        expect(extra).toBe(GENERATORS.spellScale.defaults(level).distractors);
        expect(new Set(q.payload.chips).size).toBe(q.payload.chips.length);
      }
    }
  });

  it('pins D major and Bb major spelling (sharps and flats, never mixed)', () => {
    const d = spell(
      generateQuestion(
        'spellScale',
        { scales: ['major'], roots: ['D'] },
        TUNINGS.standard,
        createRng(1),
        1,
      ),
    );
    expect(d.prompt).toBe('Put the notes of D major in order, from the root.');
    expect(d.answer).toEqual(['D', 'E', 'F#', 'G', 'A', 'B', 'C#']);
    const bb = spell(
      generateQuestion(
        'spellScale',
        { scales: ['major'], roots: ['Bb'], distractors: 2 },
        TUNINGS.standard,
        createRng(1),
        1,
      ),
    );
    expect(bb.answer).toEqual(['Bb', 'C', 'D', 'Eb', 'F', 'G', 'A']);
    // Distractors are the wrong spellings of the same sounds: A# for Bb, D# for Eb.
    const extra = bb.payload.chips.filter((c) => !bb.answer.includes(c));
    expect(extra).toHaveLength(2);
    for (const c of extra) expect(bb.answer.map(chroma)).toContain(chroma(c));
  });

  it('plays the scale upward', () => {
    const q = spell(
      generateQuestion(
        'spellScale',
        { scales: ['minorPent'], roots: ['A'] },
        TUNINGS.standard,
        createRng(1),
        1,
      ),
    );
    expect(q.sound).toEqual({ notes: ['A3', 'C4', 'D4', 'E4', 'G4'], mode: 'arp' });
  });
});

describe('scaleDegree', () => {
  it.each(tunings)('in %s, answers the degree or the note theory gives', (_, t) => {
    let askedDegree = false;
    let askedNote = false;
    for (const seed of SEEDS) {
      for (const level of [1, 2, 3, 4, 5] as const) {
        const q = choice(generateQuestion('scaleDegree', {}, t, createRng(seed), level));
        const right = q.payload.options[q.answer]!;
        const note = /^In (\S+) (.+), which note is degree (\S+)\?$/.exec(q.prompt);
        const degree = /^In (\S+) (.+), which degree is (\S+)\?$/.exec(q.prompt);
        const m = (note ?? degree)!;
        expect(m).not.toBeNull();
        const root = m[1] as PitchClass;
        const scale = NAME_TO_SCALE.get(m[2]!)!;
        const labels = scaleDegreeLabels(scale);
        const notes = scaleNotes(root, scale);
        if (note) {
          askedNote = true;
          expect(right).toBe(notes[labels.indexOf(m[3]!)]);
          for (const o of q.payload.options) expect(notes).toContain(o);
        } else {
          askedDegree = true;
          expect(right).toBe(labels[notes.indexOf(m[3] as PitchClass)]);
          for (const o of q.payload.options) expect(labels).toContain(o);
        }
        expect(new Set(q.payload.options).size).toBe(4);
        expect(q.srsItemId).toMatch(/^scaleDegree:/);
      }
    }
    expect(askedDegree && askedNote).toBe(true);
  });

  it('pins "5th of C major" to G', () => {
    const q = choice(
      generateQuestion(
        'scaleDegree',
        { scales: ['major'], roots: ['C'], degrees: [5], ask: 'note' },
        TUNINGS.standard,
        createRng(1),
        1,
      ),
    );
    expect(q.prompt).toBe('In C major, which note is degree 5?');
    expect(q.payload.options[q.answer]).toBe('G');
    expect(q.srsItemId).toBe('scaleDegree:C:major:5');
  });

  it('level 1 asks for the note on the 1st, 3rd or 5th step of C or A', () => {
    const d1 = GENERATORS.scaleDegree.defaults(1);
    expect(d1).toMatchObject({ roots: ['C', 'A'], degrees: [1, 3, 5], ask: 'note' });
    for (const seed of SEEDS) {
      const q = choice(generateQuestion('scaleDegree', {}, TUNINGS.standard, createRng(seed), 1));
      const m = /^In ([CA]) (major|minor pentatonic), which note is degree (\S+)\?$/.exec(q.prompt);
      expect(m, q.prompt).not.toBeNull();
      const labels = scaleDegreeLabels(NAME_TO_SCALE.get(m![2]!)!);
      expect([1, 3, 5]).toContain(labels.indexOf(m![3]!) + 1);
    }
  });
});

describe('completeScale regressions', () => {
  // Found by the property test: F# natural minor on frets 0 to 5 has no F# on most strings.
  it('only picks a one-string run that has a root to keep on the board', () => {
    for (const seed of SEEDS) {
      const q = complete(
        generateQuestion(
          'completeScale',
          { scales: ['naturalMinor'], roots: ['F#'], shape: 'string', frets: [0, 5] },
          TUNINGS.standard,
          createRng(seed),
          1,
        ),
      );
      expect(q.payload.board.shown.some((m) => m.degree === '1')).toBe(true);
    }
  });
});

describe('scale generators refuse what theory cannot spell', () => {
  it('skips G## major (its 3rd would be B##, past what a note name can hold)', () => {
    for (const id of ['spellScale', 'scaleDegree', 'completeScale'] as const) {
      expect(() =>
        generateQuestion(
          id,
          { scales: ['major'], roots: ['G##'] },
          TUNINGS.standard,
          createRng(1),
          4,
        ),
      ).toThrow(/No scale/);
    }
  });

  it('scaleDegree refuses degrees no scale has', () => {
    expect(() =>
      generateQuestion(
        'scaleDegree',
        { scales: ['minorPent'], degrees: [6, 7] },
        TUNINGS.standard,
        createRng(1),
        1,
      ),
    ).toThrow(/No scale has/);
  });
});
