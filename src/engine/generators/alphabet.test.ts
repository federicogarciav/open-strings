import { describe, expect, it } from 'vitest';
import {
  TUNINGS,
  TUNING_IDS,
  chroma,
  isPitchClass,
  letterOf,
  stepLetter,
  type Letter,
  type PitchClass,
} from '../../theory';
import { createRng } from '../rng';
import { GENERATORS, generateQuestion } from './registry';
import type { ChoiceQuestion, Question } from './types';

const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);
const choice = (q: Question): ChoiceQuestion => {
  if (q.type !== 'multipleChoice') throw new Error(q.type);
  return q;
};
const right = (q: ChoiceQuestion) => q.payload.options[q.answer]!;

/** Reads "What letter comes after G?" / "What letter is 2 before C?" back into start and steps. */
function letterQuestion(prompt: string): { start: Letter; steps: number } {
  const one = /^What letter comes (after|before) ([A-G])\?$/.exec(prompt);
  if (one) return { start: one[2] as Letter, steps: one[1] === 'after' ? 1 : -1 };
  const many = /^What letter is (\d) (after|before) ([A-G])\?$/.exec(prompt);
  if (!many) throw new Error(`unexpected prompt "${prompt}"`);
  return { start: many[3] as Letter, steps: Number(many[1]) * (many[2] === 'after' ? 1 : -1) };
}

const STEP_WORDS: Record<string, number> = {
  'a half step': 1,
  'a whole step': 2,
  '3 half steps': 3,
};

/** Reads "What note is a whole step below F#?" back into start and semitones. */
function halfStepQuestion(prompt: string): { start: PitchClass; semitones: number } {
  const m = /^What note is (a half step|a whole step|3 half steps) (above|below) (\S+)\?$/.exec(
    prompt,
  );
  if (!m || !isPitchClass(m[3]!)) throw new Error(`unexpected prompt "${prompt}"`);
  return { start: m[3], semitones: STEP_WORDS[m[1]!]! * (m[2] === 'above' ? 1 : -1) };
}

describe('alphabetStep', () => {
  it('climbs from one letter up, to letters both ways, to half and whole steps', () => {
    const d = GENERATORS.alphabetStep.defaults;
    expect(d(1)).toMatchObject({ mode: 'letters', steps: [1, 1], direction: 'up' });
    expect(d(2)).toMatchObject({ mode: 'letters', steps: [1, 2], direction: 'both' });
    expect(d(3)).toMatchObject({
      mode: 'halfSteps',
      steps: [1, 1],
      direction: 'up',
      naturalsOnly: true,
    });
    expect(d(4)).toMatchObject({
      mode: 'halfSteps',
      steps: [1, 2],
      direction: 'both',
      naturalsOnly: false,
    });
    expect(d(5)).toMatchObject({
      mode: 'halfSteps',
      steps: [1, 3],
      direction: 'both',
      naturalsOnly: false,
    });
  });

  it('answers the letter the alphabet gives, wrapping G to A', () => {
    let wrapped = false;
    for (const seed of SEEDS) {
      for (const level of [1, 2] as const) {
        const q = choice(
          generateQuestion('alphabetStep', {}, TUNINGS.standard, createRng(seed), level),
        );
        const { start, steps } = letterQuestion(q.prompt);
        expect(right(q)).toBe(stepLetter(start, steps));
        expect(q.payload.options).toHaveLength(4);
        expect(new Set(q.payload.options).size).toBe(4);
        for (const o of q.payload.options) expect(o).toMatch(/^[A-G]$/);
        if (level === 1) expect(steps).toBe(1);
        if (start === 'G' && steps > 0) wrapped = true;
      }
    }
    expect(wrapped).toBe(true);
  });

  it('pins "what comes after G" to A', () => {
    // The syllabus example (lesson 1.1), forced with a one-letter range.
    const hits = SEEDS.map((seed) =>
      choice(
        generateQuestion('alphabetStep', { mode: 'letters' }, TUNINGS.standard, createRng(seed), 1),
      ),
    ).filter((q) => q.prompt === 'What letter comes after G?');
    expect(hits.length).toBeGreaterThan(0);
    for (const q of hits) expect(right(q)).toBe('A');
  });

  it.each(TUNING_IDS)('half steps land on the right pitch whatever the tuning (%s)', (id) => {
    let sawWholeStep = false;
    for (const seed of SEEDS) {
      for (const level of [3, 4, 5] as const) {
        const q = choice(generateQuestion('alphabetStep', {}, TUNINGS[id], createRng(seed), level));
        const { start, semitones } = halfStepQuestion(q.prompt);
        expect(chroma(right(q) as PitchClass)).toBe((((chroma(start) + semitones) % 12) + 12) % 12);
        expect(new Set(q.payload.options.map((o) => chroma(o as PitchClass))).size).toBe(4);
        if (level === 3) {
          expect(start).toMatch(/^[A-G]$/);
          expect(semitones).toBe(1);
        }
        if (Math.abs(semitones) === 2) sawWholeStep = true;
      }
    }
    expect(sawWholeStep).toBe(true);
  });

  it('a whole step is the next letter: C# up is D#, Ab down is Gb', () => {
    let checked = 0;
    for (let seed = 1; seed < 300; seed++) {
      for (const level of [4, 5] as const) {
        const q = choice(
          generateQuestion('alphabetStep', {}, TUNINGS.standard, createRng(seed), level),
        );
        const { start, semitones } = halfStepQuestion(q.prompt);
        if (Math.abs(semitones) !== 2) continue;
        const answer = right(q);
        if (!isPitchClass(answer)) throw new Error(answer);
        expect(letterOf(answer), q.prompt).toBe(stepLetter(letterOf(start), Math.sign(semitones)));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(50);
  });

  it('E up a half step is F and B up a half step is C: no sharp in the gap', () => {
    const answers = new Map<string, string>();
    for (let seed = 1; seed < 200; seed++) {
      const q = choice(generateQuestion('alphabetStep', {}, TUNINGS.standard, createRng(seed), 3));
      answers.set(q.prompt, right(q));
    }
    expect(answers.get('What note is a half step above E?')).toBe('F');
    expect(answers.get('What note is a half step above B?')).toBe('C');
    expect(answers.get('What note is a half step above F?')).toBe('F#');
  });

  it('spells with flats when asked', () => {
    for (const seed of SEEDS) {
      const q = choice(
        generateQuestion(
          'alphabetStep',
          { accidentals: 'flats' },
          TUNINGS.standard,
          createRng(seed),
          4,
        ),
      );
      for (const o of q.payload.options) expect(o).not.toContain('#');
    }
  });
});

describe('enharmonic', () => {
  it('goes from sharps, to flats, to both, then adds E#, B#, Fb and Cb', () => {
    const d = GENERATORS.enharmonic.defaults;
    expect(d(1)).toMatchObject({ from: 'sharps', whiteKeys: false });
    expect(d(2)).toMatchObject({ from: 'flats', whiteKeys: false });
    expect(d(3)).toMatchObject({ from: 'both', whiteKeys: false });
    expect(d(4)).toMatchObject({ from: 'both', whiteKeys: true });
    expect(d(5)).toMatchObject({ from: 'both', whiteKeys: true });
  });

  it.each(TUNING_IDS)('answers the other name of the same sound (%s)', (id) => {
    const asked = new Set<string>();
    for (const seed of SEEDS) {
      for (const level of [1, 2, 3, 4, 5] as const) {
        const q = choice(generateQuestion('enharmonic', {}, TUNINGS[id], createRng(seed), level));
        const m = /^Which name is the same note as (\S+)\?$/.exec(q.prompt);
        expect(m).not.toBeNull();
        const pc = m![1] as PitchClass;
        asked.add(pc);
        const answer = right(q) as PitchClass;
        expect(answer).not.toBe(pc);
        expect(chroma(answer)).toBe(chroma(pc));
        expect(letterOf(answer)).not.toBe(letterOf(pc));
        const chromas = q.payload.options.map((o) => chroma(o as PitchClass));
        expect(new Set(chromas).size).toBe(4);
        if (level === 1) expect(pc).toMatch(/^[A-G]#$/);
        if (level === 2) expect(pc).toMatch(/^[A-G]b$/);
        if (level <= 3) expect(['E#', 'B#', 'Fb', 'Cb']).not.toContain(pc);
      }
    }
    expect([...asked].some((pc) => ['E#', 'B#', 'Fb', 'Cb'].includes(pc))).toBe(true);
  });

  it('pins C# = Db, E# = F and Cb = B', () => {
    const seen = new Map<string, string>();
    for (let seed = 1; seed < 300; seed++) {
      const q = choice(generateQuestion('enharmonic', {}, TUNINGS.standard, createRng(seed), 4));
      seen.set(q.prompt, right(q));
    }
    expect(seen.get('Which name is the same note as C#?')).toBe('Db');
    expect(seen.get('Which name is the same note as E#?')).toBe('F');
    expect(seen.get('Which name is the same note as Cb?')).toBe('B');
  });
});
