import { Chord } from 'tonal';
import { describe, expect, it } from 'vitest';
import { CHORD_QUALITIES, chordNotes, chordQualityOf, chordSymbol } from './chords';
import type { ChordQuality, PitchClass } from './types';

describe('chordNotes', () => {
  it.each([
    ['C', '5', ['C', 'G']],
    ['C', 'maj', ['C', 'E', 'G']],
    ['A', 'min', ['A', 'C', 'E']],
    ['B', 'dim', ['B', 'D', 'F']],
    ['C', 'aug', ['C', 'E', 'G#']],
    ['D', 'sus2', ['D', 'E', 'A']],
    ['D', 'sus4', ['D', 'G', 'A']],
    ['F', 'maj7', ['F', 'A', 'C', 'E']],
    ['E', 'min7', ['E', 'G', 'B', 'D']],
    ['G', '7', ['G', 'B', 'D', 'F']],
    ['C', 'add9', ['C', 'E', 'G', 'D']],
    ['B', 'm7b5', ['B', 'D', 'F', 'A']],
    ['Eb', 'min', ['Eb', 'Gb', 'Bb']],
    ['F#', 'maj', ['F#', 'A#', 'C#']],
  ] as const)('%s %s', (root, quality, expected) => {
    expect(chordNotes(root, quality)).toEqual(expected);
  });

  it('lists section 4 qualities plus m7b5', () => {
    expect(CHORD_QUALITIES).toEqual([
      '5',
      'maj',
      'min',
      'dim',
      'aug',
      'sus2',
      'sus4',
      'maj7',
      'min7',
      '7',
      'add9',
      'm7b5',
    ]);
  });

  it.each([
    ['C', 'maj', 'C'],
    ['A', 'min', 'Am'],
    ['B', 'dim', 'Bdim'],
    ['C', 'aug', 'Caug'],
    ['E', '5', 'E5'],
    ['D', 'sus2', 'Dsus2'],
    ['D', 'sus4', 'Dsus4'],
    ['F', 'maj7', 'Fmaj7'],
    ['E', 'min7', 'Em7'],
    ['G', '7', 'G7'],
    ['C', 'add9', 'Cadd9'],
    ['B', 'm7b5', 'Bm7b5'],
  ] as const)('%s %s is written %s', (root, quality, symbol) => {
    expect(chordSymbol(root, quality)).toBe(symbol);
  });

  // Every quality on every root against tonal's chord dictionary (sets: tonal orders add9 as 1 3 5 9 too).
  const roots: PitchClass[] = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  const cases = CHORD_QUALITIES.flatMap((q) => roots.map((r) => [r, q] as const));
  it.each(cases)('%s %s matches tonal', (root, quality) => {
    const expected = Chord.get(chordSymbol(root, quality)).notes;
    expect(expected.length).toBeGreaterThan(1);
    expect(chordNotes(root, quality)).toEqual(expected);
  });
});

describe('chordQualityOf', () => {
  it.each([
    ['C', ['C', 'E', 'G'], 'maj'],
    ['D', ['D', 'F', 'A'], 'min'],
    ['B', ['B', 'D', 'F'], 'dim'],
    ['G', ['G', 'B', 'D', 'F'], '7'],
    ['B', ['B', 'D', 'F', 'A'], 'm7b5'],
    ['E', ['E', 'B'], '5'],
  ] as const)('%s %j is %s', (root, notes, quality) => {
    expect(chordQualityOf(root, notes)).toBe(quality satisfies ChordQuality);
  });

  it('returns null for an unknown stack', () => {
    expect(chordQualityOf('C', ['C', 'D', 'E'])).toBeNull();
    expect(chordQualityOf('C', ['C', 'E', 'G', 'B', 'D'])).toBeNull();
  });
});

describe('chordQualityOf edge cases', () => {
  it('skips qualities that cannot be spelled from the root', () => {
    expect(chordQualityOf('B#', ['B#', 'D#', 'F##'])).toBe('min');
    expect(chordQualityOf('B#', ['B#', 'D#', 'F#'])).toBe('dim');
    expect(chordQualityOf('B#', ['B#', 'D##', 'F##', 'A#'])).toBe('7');
  });
});
