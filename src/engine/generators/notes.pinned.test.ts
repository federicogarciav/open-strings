import { describe, expect, it } from 'vitest';
import { TUNINGS, chroma, noteAt, positionsOf } from '../../theory';
import { createRng } from '../rng';
import { generateQuestion, resolveParams } from './registry';
import { isTapQuestion, type TapQuestion } from './types';

// C3: findNote can be told which note to ask for, so "One note everywhere" always asks for C.

const SEEDS = Array.from({ length: 50 }, (_, i) => i + 1);
const key = (p: { string: number; fret: number }) => `${p.string}:${p.fret}`;

function find(params: Record<string, unknown>, seed: number, tuning = TUNINGS.standard) {
  const q = generateQuestion('findNote', params, tuning, createRng(seed), 1);
  if (!isTapQuestion(q)) throw new Error(q.type);
  return q satisfies TapQuestion;
}

const WHOLE_NECK = {
  strings: [1, 2, 3, 4, 5, 6],
  frets: [0, 12],
  naturalsOnly: true,
  oneString: false,
};

describe('findNote with a note', () => {
  it('asks for that note every time, and wants every place it sits', () => {
    for (const seed of SEEDS) {
      const q = find({ ...WHOLE_NECK, note: 'C' }, seed);
      expect(q.prompt).toBe('Tap every C on every string, frets 0–12.');
      expect(q.answer.map(key).sort()).toEqual(
        positionsOf('C', TUNINGS.standard, [0, 12]).map(key).sort(),
      );
      // One C on each of the six strings.
      expect(q.answer).toHaveLength(6);
      // The lowest of them is what plays: C3, at fret 3 of the A string.
      expect(q.sound).toEqual({ notes: ['C3'], mode: 'arp' });
    }
  });

  it('follows the tuning', () => {
    const q = find({ ...WHOLE_NECK, note: 'C' }, 1, TUNINGS.facgce);
    expect(q.answer.map(key).sort()).toEqual(
      positionsOf('C', TUNINGS.facgce, [0, 12]).map(key).sort(),
    );
    for (const p of q.answer) expect(chroma(noteAt(TUNINGS.facgce, p).pc)).toBe(chroma('C'));
  });

  it('keeps the spelling it was given', () => {
    const q = find({ ...WHOLE_NECK, naturalsOnly: false, note: 'Gb' }, 1);
    expect(q.prompt).toBe('Tap every Gb on every string, frets 0–12.');
    expect(q.payload.reveal.map((m) => m.name)).toEqual(q.answer.map(() => 'Gb'));
    expect(q.sound).toEqual({ notes: ['Gb2'], mode: 'arp' });
  });

  it('with one string per question, picks only a string that has the note in the window', () => {
    // Frets 0 to 3 hold a C on strings 2 (fret 1) and 5 (fret 3) only.
    const asked = new Set<number>();
    for (const seed of SEEDS) {
      const q = find({ ...WHOLE_NECK, frets: [0, 3], oneString: true, note: 'C' }, seed);
      expect(q.answer).toHaveLength(1);
      asked.add(q.answer[0]!.string);
    }
    expect([...asked].sort()).toEqual([2, 5]);
  });

  it('throws when the window has no such note', () => {
    expect(() => find({ ...WHOLE_NECK, frets: [0, 0], note: 'C' }, 1)).toThrow(/no note/i);
    expect(() => find({ ...WHOLE_NECK, note: 'F#' }, 1)).toThrow(/no note/i);
    expect(() => find({ ...WHOLE_NECK, frets: [0, 0], oneString: true, note: 'C' }, 1)).toThrow(
      /no note/i,
    );
  });

  it('rejects something that is not a note name, and nameNote has no such option', () => {
    expect(() => resolveParams('findNote', { note: 'H' }, 1)).toThrow(/not a note name/);
    expect(() => resolveParams('nameNote', { note: 'C' }, 1)).toThrow(/note/);
  });
});
