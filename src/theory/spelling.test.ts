import { describe, expect, it } from 'vitest';
import { formatNote } from './notes';
import { spellChroma, spellMidi } from './spelling';

describe('spellChroma by accidentals setting', () => {
  it('spells naturals the same in every setting', () => {
    for (const accidentals of ['sharps', 'flats', 'auto'] as const) {
      expect([0, 2, 4, 5, 7, 9, 11].map((c) => spellChroma(c, { accidentals }))).toEqual([
        'C',
        'D',
        'E',
        'F',
        'G',
        'A',
        'B',
      ]);
    }
  });

  it('sharps', () => {
    expect([1, 3, 6, 8, 10].map((c) => spellChroma(c, { accidentals: 'sharps' }))).toEqual([
      'C#',
      'D#',
      'F#',
      'G#',
      'A#',
    ]);
  });

  it('flats', () => {
    expect([1, 3, 6, 8, 10].map((c) => spellChroma(c, { accidentals: 'flats' }))).toEqual([
      'Db',
      'Eb',
      'Gb',
      'Ab',
      'Bb',
    ]);
  });

  it('auto uses the most common name for each black key', () => {
    expect([1, 3, 6, 8, 10].map((c) => spellChroma(c, { accidentals: 'auto' }))).toEqual([
      'C#',
      'Eb',
      'F#',
      'Ab',
      'Bb',
    ]);
  });

  it('defaults to auto', () => {
    expect(spellChroma(3)).toBe('Eb');
    expect(spellChroma(3, {})).toBe('Eb');
  });

  it('wraps chroma outside 0..11', () => {
    expect(spellChroma(13, { accidentals: 'sharps' })).toBe('C#');
    expect(spellChroma(-2, { accidentals: 'flats' })).toBe('Bb');
  });
});

describe('spellChroma by key context', () => {
  it('uses the key scale spelling for notes in the key', () => {
    expect(spellChroma(5, { key: { tonic: 'F#', mode: 'major' } })).toBe('E#');
    expect(spellChroma(11, { key: { tonic: 'Gb', mode: 'major' } })).toBe('Cb');
    expect(spellChroma(10, { key: { tonic: 'F', mode: 'major' } })).toBe('Bb');
    expect(spellChroma(6, { key: { tonic: 'E', mode: 'minor' } })).toBe('F#');
  });

  it('key context wins over the accidentals setting', () => {
    expect(spellChroma(10, { key: { tonic: 'F', mode: 'major' }, accidentals: 'sharps' })).toBe(
      'Bb',
    );
    expect(spellChroma(6, { key: { tonic: 'D', mode: 'major' }, accidentals: 'flats' })).toBe('F#');
  });

  it('spells the raised 7th of a minor key as a leading tone (harmonic minor)', () => {
    const minor = (tonic: 'A' | 'D' | 'G' | 'F#' | 'C#' | 'G#' | 'E') =>
      ({ key: { tonic, mode: 'minor' } }) as const;
    expect(spellChroma(8, minor('A'))).toBe('G#');
    expect(spellChroma(1, minor('D'))).toBe('C#');
    expect(spellChroma(6, minor('G'))).toBe('F#');
    expect(spellChroma(5, minor('F#'))).toBe('E#');
    expect(spellChroma(0, minor('C#'))).toBe('B#');
    expect(spellChroma(7, minor('G#'))).toBe('F##');
    expect(spellChroma(3, minor('E'))).toBe('D#');
  });

  it('spells b3, b5, b6 and b7 as flats in sharp keys (blue notes, borrowed chords)', () => {
    expect(spellChroma(10, { key: { tonic: 'G', mode: 'major' } })).toBe('Bb');
    expect(spellChroma(3, { key: { tonic: 'G', mode: 'major' } })).toBe('Eb');
    expect(spellChroma(10, { key: { tonic: 'D', mode: 'major' } })).toBe('Bb');
    expect(spellChroma(10, { key: { tonic: 'E', mode: 'major' } })).toBe('Bb');
    expect(spellChroma(3, { key: { tonic: 'A', mode: 'major' } })).toBe('Eb');
  });

  it('spells every note outside the key by its interval from the tonic', () => {
    expect(spellChroma(8, { key: { tonic: 'F', mode: 'major' } })).toBe('Ab');
    expect(spellChroma(1, { key: { tonic: 'C', mode: 'major' } })).toBe('Db');
    expect(spellChroma(6, { key: { tonic: 'C', mode: 'major' } })).toBe('Gb');
    expect(spellChroma(1, { key: { tonic: 'A', mode: 'minor' } })).toBe('C#');
  });

  it('ignores the accidentals setting when a key is given', () => {
    expect(spellChroma(10, { key: { tonic: 'C', mode: 'major' }, accidentals: 'sharps' })).toBe(
      'Bb',
    );
    expect(spellChroma(8, { key: { tonic: 'A', mode: 'minor' }, accidentals: 'flats' })).toBe('G#');
  });

  it('falls back to the setting when the key cannot spell a note', () => {
    // The 2nd of B## major would be C###.
    expect(spellChroma(3, { key: { tonic: 'B##', mode: 'major' }, accidentals: 'sharps' })).toBe(
      'D#',
    );
    // F## major can still spell its 7th: E##.
    expect(spellChroma(6, { key: { tonic: 'F##', mode: 'major' } })).toBe('E##');
  });
});

describe('spellMidi', () => {
  it('spells a midi note with the right octave', () => {
    expect(formatNote(spellMidi(61, { accidentals: 'flats' }))).toBe('Db4');
    expect(formatNote(spellMidi(61))).toBe('C#4');
    expect(formatNote(spellMidi(65, { key: { tonic: 'F#', mode: 'major' } }))).toBe('E#4');
    expect(formatNote(spellMidi(60, { key: { tonic: 'C#', mode: 'major' } }))).toBe('B#3');
    expect(formatNote(spellMidi(59, { key: { tonic: 'Gb', mode: 'major' } }))).toBe('Cb4');
  });
});
