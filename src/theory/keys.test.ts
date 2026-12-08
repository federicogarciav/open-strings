import { Key as TonalKey } from 'tonal';
import { describe, expect, it } from 'vitest';
import {
  MAJOR_KEY_TONICS,
  MINOR_KEY_TONICS,
  borrowedChords,
  chordForNumeral,
  circleOfFifths,
  diatonicSevenths,
  diatonicTriads,
  keyScale,
  keySignature,
  relativeKey,
  parentScale,
  romanNumeral,
  scaleTriads,
  spellRoot,
} from './keys';
import { SCALE_IDS, scaleNotes } from './scales';
import { FLAT_NAMES, SHARP_NAMES, alterationOf, chroma } from './notes';
import type { Key } from './types';

const major = (tonic: Key['tonic']): Key => ({ tonic, mode: 'major' });
const minor = (tonic: Key['tonic']): Key => ({ tonic, mode: 'minor' });

describe('key lists', () => {
  it('has the 15 major and 15 minor key signatures', () => {
    expect(MAJOR_KEY_TONICS).toEqual([
      'C',
      'G',
      'D',
      'A',
      'E',
      'B',
      'F#',
      'C#',
      'F',
      'Bb',
      'Eb',
      'Ab',
      'Db',
      'Gb',
      'Cb',
    ]);
    expect(MINOR_KEY_TONICS).toEqual([
      'A',
      'E',
      'B',
      'F#',
      'C#',
      'G#',
      'D#',
      'A#',
      'D',
      'G',
      'C',
      'F',
      'Bb',
      'Eb',
      'Ab',
    ]);
  });

  it('key scale is the major or natural minor scale', () => {
    expect(keyScale(major('G'))).toEqual(['G', 'A', 'B', 'C', 'D', 'E', 'F#']);
    expect(keyScale(minor('E'))).toEqual(['E', 'F#', 'G', 'A', 'B', 'C', 'D']);
  });
});

describe('diatonic chords', () => {
  it('C major triads with numerals', () => {
    expect(diatonicTriads(major('C')).map((c) => [c.numeral, c.symbol])).toEqual([
      ['I', 'C'],
      ['ii', 'Dm'],
      ['iii', 'Em'],
      ['IV', 'F'],
      ['V', 'G'],
      ['vi', 'Am'],
      ['vii°', 'Bdim'],
    ]);
  });

  it('A minor triads with numerals', () => {
    expect(diatonicTriads(minor('A')).map((c) => [c.numeral, c.symbol])).toEqual([
      ['i', 'Am'],
      ['ii°', 'Bdim'],
      ['III', 'C'],
      ['iv', 'Dm'],
      ['v', 'Em'],
      ['VI', 'F'],
      ['VII', 'G'],
    ]);
  });

  it('G major sevenths with numerals', () => {
    expect(diatonicSevenths(major('G')).map((c) => [c.numeral, c.symbol])).toEqual([
      ['Imaj7', 'Gmaj7'],
      ['ii7', 'Am7'],
      ['iii7', 'Bm7'],
      ['IVmaj7', 'Cmaj7'],
      ['V7', 'D7'],
      ['vi7', 'Em7'],
      ['viiø7', 'F#m7b5'],
    ]);
  });

  it('E minor sevenths with numerals', () => {
    expect(diatonicSevenths(minor('E')).map((c) => c.numeral)).toEqual([
      'i7',
      'iiø7',
      'IIImaj7',
      'iv7',
      'v7',
      'VImaj7',
      'VII7',
    ]);
  });

  it('carries degree, root, quality and notes', () => {
    expect(diatonicTriads(major('D'))[4]).toEqual({
      degree: 5,
      numeral: 'V',
      root: 'A',
      quality: 'maj',
      symbol: 'A',
      notes: ['A', 'C#', 'E'],
    });
  });

  // Generated table: every major and minor key against tonal.
  it.each(MAJOR_KEY_TONICS)('%s major matches tonal', (tonic) => {
    const t = TonalKey.majorKey(tonic);
    expect(diatonicTriads(major(tonic)).map((c) => c.symbol)).toEqual(t.triads);
    expect(diatonicSevenths(major(tonic)).map((c) => c.symbol)).toEqual(t.chords);
  });

  it.each(MINOR_KEY_TONICS)('%s minor matches tonal', (tonic) => {
    const t = TonalKey.minorKey(tonic).natural;
    expect(diatonicTriads(minor(tonic)).map((c) => c.symbol)).toEqual(t.triads);
    expect(diatonicSevenths(minor(tonic)).map((c) => c.symbol)).toEqual(t.chords);
  });
});

describe('numerals', () => {
  it('finds the chord for a numeral', () => {
    expect(chordForNumeral(major('G'), 'IV').symbol).toBe('C');
    expect(chordForNumeral(major('G'), 'vii°').symbol).toBe('F#dim');
    expect(chordForNumeral(major('A'), 'V7').symbol).toBe('E7');
    expect(chordForNumeral(minor('A'), 'VII').symbol).toBe('G');
  });

  it('finds borrowed chords in a major key', () => {
    expect(chordForNumeral(major('C'), 'bVI').symbol).toBe('Ab');
    expect(chordForNumeral(major('C'), 'bVII').symbol).toBe('Bb');
  });

  it('refuses an unknown numeral', () => {
    expect(() => chordForNumeral(major('C'), 'II')).toThrow(/numeral/i);
    expect(() => chordForNumeral(minor('A'), 'bVI')).toThrow(/numeral/i);
  });

  it('borrowed bVI and bVII come from the parallel minor', () => {
    expect(borrowedChords('C').map((c) => [c.numeral, c.symbol, c.notes])).toEqual([
      ['bVI', 'Ab', ['Ab', 'C', 'Eb']],
      ['bVII', 'Bb', ['Bb', 'D', 'F']],
    ]);
    expect(borrowedChords('E').map((c) => c.symbol)).toEqual(['C', 'D']);
    expect(borrowedChords('G').map((c) => c.degree)).toEqual([6, 7]);
  });
});

describe('key signature', () => {
  it.each([
    ['C', 'major', 0, 'none', []],
    ['G', 'major', 1, 'sharps', ['F#']],
    ['D', 'major', 2, 'sharps', ['F#', 'C#']],
    ['F', 'major', 1, 'flats', ['Bb']],
    ['Eb', 'major', 3, 'flats', ['Bb', 'Eb', 'Ab']],
    ['C#', 'major', 7, 'sharps', ['F#', 'C#', 'G#', 'D#', 'A#', 'E#', 'B#']],
    ['Cb', 'major', 7, 'flats', ['Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Cb', 'Fb']],
    ['A', 'minor', 0, 'none', []],
    ['E', 'minor', 1, 'sharps', ['F#']],
    ['D', 'minor', 1, 'flats', ['Bb']],
    ['C', 'minor', 3, 'flats', ['Bb', 'Eb', 'Ab']],
  ] as const)('%s %s has %i %s', (tonic, mode, count, type, accidentals) => {
    expect(keySignature({ tonic, mode })).toEqual({ count, type, accidentals });
  });

  it.each(MAJOR_KEY_TONICS)('%s major count matches tonal', (tonic) => {
    expect(keySignature(major(tonic)).count).toBe(TonalKey.majorKey(tonic).keySignature.length);
  });
});

describe('relative keys and the circle', () => {
  it('relative minor and major', () => {
    expect(relativeKey(major('C'))).toEqual(minor('A'));
    expect(relativeKey(major('G'))).toEqual(minor('E'));
    expect(relativeKey(major('Bb'))).toEqual(minor('G'));
    expect(relativeKey(minor('F#'))).toEqual(major('A'));
    expect(relativeKey(minor('C'))).toEqual(major('Eb'));
  });

  it.each(MAJOR_KEY_TONICS)('relative of %s major matches tonal', (tonic) => {
    expect(relativeKey(major(tonic)).tonic).toBe(TonalKey.majorKey(tonic).minorRelative);
  });

  it('circle of fifths, majors', () => {
    expect(circleOfFifths()).toEqual([
      'C',
      'G',
      'D',
      'A',
      'E',
      'B',
      'F#',
      'Db',
      'Ab',
      'Eb',
      'Bb',
      'F',
    ]);
    expect(circleOfFifths('major')).toEqual(circleOfFifths());
  });

  it('circle of fifths, minors', () => {
    expect(circleOfFifths('minor')).toEqual([
      'A',
      'E',
      'B',
      'F#',
      'C#',
      'G#',
      'D#',
      'Bb',
      'F',
      'C',
      'G',
      'D',
    ]);
  });
});

describe('romanNumeral', () => {
  it.each([
    [1, 'maj', 'I'],
    [2, 'min', 'ii'],
    [7, 'dim', 'vii°'],
    [3, 'aug', 'III+'],
    [5, '5', 'V5'],
    [4, 'sus2', 'IVsus2'],
    [5, 'sus4', 'Vsus4'],
    [1, 'maj7', 'Imaj7'],
    [6, 'min7', 'vi7'],
    [5, '7', 'V7'],
    [4, 'add9', 'IVadd9'],
    [7, 'm7b5', 'viiø7'],
  ] as const)('degree %i %s is %s', (degree, quality, expected) => {
    expect(romanNumeral(degree, quality)).toBe(expected);
  });

  it('refuses a degree outside 1..7', () => {
    expect(() => romanNumeral(0, 'maj')).toThrow(RangeError);
    expect(() => romanNumeral(8, 'maj')).toThrow(RangeError);
  });
});

describe('scaleTriads', () => {
  const symbols = (...args: Parameters<typeof scaleTriads>) =>
    scaleTriads(...args).map((c) => c.symbol);

  it('stacks thirds on a mode: D Phrygian', () => {
    expect(symbols('D', 'phrygian')).toEqual(['Dm', 'Eb', 'F', 'Gm', 'Adim', 'Bb', 'Cm']);
  });

  it('matches the key for major and natural minor', () => {
    expect(scaleTriads('F', 'major')).toEqual(diatonicTriads(major('F')));
    expect(scaleTriads('A', 'naturalMinor')).toEqual(diatonicTriads(minor('A')));
  });

  it('uses the parent key for the pentatonics and blues', () => {
    expect(scaleTriads('E', 'minorPent')).toEqual(diatonicTriads(minor('E')));
    expect(scaleTriads('E', 'blues')).toEqual(diatonicTriads(minor('E')));
    expect(scaleTriads('G', 'majorPent')).toEqual(diatonicTriads(major('G')));
  });

  it('has the augmented III of harmonic minor', () => {
    expect(symbols('A', 'harmonicMinor')).toEqual(['Am', 'Bdim', 'Caug', 'Dm', 'E', 'F', 'G#dim']);
  });

  it('every chord tone is in the parent 7-note scale, for every scale and root', () => {
    const roots = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
    for (const id of SCALE_IDS) {
      for (const root of roots) {
        const chords = scaleTriads(root, id);
        expect(chords).toHaveLength(7);
        const pool = new Set(chords.map((c) => chroma(c.root)));
        for (const c of chords) {
          for (const pc of c.notes) expect(pool.has(chroma(pc))).toBe(true);
        }
        // The scale's own notes are all chord roots (pentatonics are a subset of the parent);
        // the blues b5 is the one passing note outside it.
        const own = scaleNotes(root, id).filter((_, i) => !(id === 'blues' && i === 3));
        for (const pc of own) expect(pool.has(chroma(pc))).toBe(true);
      }
    }
  });
});

describe('parentScale', () => {
  it('is natural minor for minor pent and blues, major for major pent, the scale itself otherwise', () => {
    expect(parentScale('minorPent')).toBe('naturalMinor');
    expect(parentScale('blues')).toBe('naturalMinor');
    expect(parentScale('majorPent')).toBe('major');
    expect(parentScale('dorian')).toBe('dorian');
    expect(parentScale('harmonicMinor')).toBe('harmonicMinor');
  });
});

describe('spellRoot', () => {
  it('picks the spelling with fewer accidentals, keeping the given one on a tie', () => {
    expect(spellRoot('Db', 'naturalMinor')).toBe('C#');
    expect(spellRoot('Db', 'minorPent')).toBe('C#');
    expect(spellRoot('Ab', 'naturalMinor')).toBe('G#');
    expect(spellRoot('Bb', 'locrian')).toBe('A#');
    expect(spellRoot('Db', 'phrygian')).toBe('C#');
    expect(spellRoot('Eb', 'major')).toBe('Eb');
    expect(spellRoot('Db', 'major')).toBe('Db');
    expect(spellRoot('F#', 'major')).toBe('F#');
    expect(spellRoot('E', 'phrygian')).toBe('E');
  });

  it('never gives a double sharp or flat, and keeps the pitch, for every root and scale', () => {
    for (const id of SCALE_IDS) {
      for (const root of [...SHARP_NAMES, ...FLAT_NAMES]) {
        const spelled = spellRoot(root, id);
        expect(chroma(spelled)).toBe(chroma(root));
        for (const pc of scaleNotes(spelled, id)) {
          expect(Math.abs(alterationOf(pc)), `${root} ${id}: ${pc}`).toBeLessThan(2);
        }
      }
    }
  });
});
