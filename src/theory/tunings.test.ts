import { describe, expect, it } from 'vitest';
import { formatNote } from './notes';
import {
  TUNINGS,
  TUNING_IDS,
  midiAt,
  noteAt,
  octavePositions,
  openNote,
  positionsOf,
  stringCount,
} from './tunings';

const { standard, dropD, facgce } = TUNINGS;
const pos = (string: number, fret: number) => ({ string, fret });
const fmt = (positions: { string: number; fret: number }[]) =>
  positions.map((p) => `s${p.string}f${p.fret}`);

describe('tunings', () => {
  it('lists the three tunings', () => {
    expect(TUNING_IDS).toEqual(['standard', 'dropD', 'facgce']);
    for (const id of TUNING_IDS) expect(TUNINGS[id].id).toBe(id);
  });

  it.each([
    ['standard', 'E2 A2 D3 G3 B3 E4'],
    ['dropD', 'D2 A2 D3 G3 B3 E4'],
    ['facgce', 'F2 A2 C3 G3 C4 E4'],
  ] as const)('%s is %s, lowest string first', (id, notes) => {
    expect(TUNINGS[id].strings.map(formatNote).join(' ')).toBe(notes);
    expect(TUNINGS[id].name.length).toBeGreaterThan(0);
  });

  it('string 6 is the lowest and string 1 the highest', () => {
    expect(stringCount(standard)).toBe(6);
    expect(formatNote(openNote(standard, 6))).toBe('E2');
    expect(formatNote(openNote(standard, 1))).toBe('E4');
    expect(formatNote(openNote(dropD, 6))).toBe('D2');
    expect(formatNote(openNote(facgce, 2))).toBe('C4');
  });
});

describe('noteAt', () => {
  it.each([
    [6, 0, 'E2'],
    [6, 5, 'A2'],
    [5, 3, 'C3'],
    [3, 2, 'A3'],
    [2, 1, 'C4'],
    [1, 12, 'E5'],
    [6, 1, 'F2'],
    [4, 4, 'F#3'],
    [3, 1, 'Ab3'],
  ])('standard s%if%i is %s', (string, fret, expected) => {
    expect(formatNote(noteAt(standard, pos(string, fret)))).toBe(expected);
  });

  it('uses the spelling context', () => {
    expect(formatNote(noteAt(standard, pos(3, 1), { accidentals: 'sharps' }))).toBe('G#3');
    expect(formatNote(noteAt(standard, pos(6, 1), { key: { tonic: 'F#', mode: 'major' } }))).toBe(
      'E#2',
    );
  });

  it('works in other tunings', () => {
    expect(formatNote(noteAt(dropD, pos(6, 0)))).toBe('D2');
    expect(formatNote(noteAt(dropD, pos(6, 2)))).toBe('E2');
    expect(formatNote(noteAt(facgce, pos(3, 0)))).toBe('G3');
    expect(formatNote(noteAt(facgce, pos(4, 7)))).toBe('G3');
  });

  it('gives the midi number', () => {
    expect(midiAt(standard, pos(6, 0))).toBe(40);
    expect(midiAt(standard, pos(1, 5))).toBe(69);
    expect(midiAt(dropD, pos(6, 0))).toBe(38);
  });

  it.each([pos(0, 1), pos(7, 1), pos(6, -1), pos(1, 1.5), pos(2.5, 1)])('rejects %j', (p) => {
    expect(() => noteAt(standard, p)).toThrow(RangeError);
  });
});

describe('positionsOf', () => {
  it('finds every C in standard tuning, frets 0 to 12', () => {
    expect(fmt(positionsOf('C', standard, [0, 12]))).toEqual([
      's6f8',
      's5f3',
      's4f10',
      's3f5',
      's2f1',
      's1f8',
    ]);
  });

  it('finds every C in drop D', () => {
    expect(fmt(positionsOf('C', dropD, [0, 12]))).toEqual([
      's6f10',
      's5f3',
      's4f10',
      's3f5',
      's2f1',
      's1f8',
    ]);
  });

  it('finds every C in FACGCE, open strings and 12th fret included', () => {
    expect(fmt(positionsOf('C', facgce, [0, 12]))).toEqual([
      's6f7',
      's5f3',
      's4f0',
      's4f12',
      's3f5',
      's2f0',
      's2f12',
      's1f8',
    ]);
  });

  it('matches enharmonics and respects the range', () => {
    expect(fmt(positionsOf('Db', standard, [0, 3]))).toEqual(['s2f2']);
    expect(fmt(positionsOf('C#', standard, [2, 4]))).toEqual(['s5f4', 's2f2']);
    expect(fmt(positionsOf('E', standard, [0, 0]))).toEqual(['s6f0', 's1f0']);
    expect(fmt(positionsOf('E', standard, [13, 17]))).toEqual(['s4f14', 's2f17']);
    expect(fmt(positionsOf('E', standard, [0, 24]))).toHaveLength(14);
  });

  it('refuses an empty or negative range', () => {
    expect(() => positionsOf('C', standard, [5, 4])).toThrow(RangeError);
    expect(() => positionsOf('C', standard, [-1, 4])).toThrow(RangeError);
  });
});

describe('octavePositions', () => {
  it('finds the other places of the same pitch class with their octave offset', () => {
    const result = octavePositions(standard, pos(6, 5), [0, 12]);
    expect(result.map((r) => [`s${r.pos.string}f${r.pos.fret}`, r.octaves])).toEqual([
      ['s5f0', 0],
      ['s5f12', 1],
      ['s4f7', 1],
      ['s3f2', 1],
      ['s2f10', 2],
      ['s1f5', 2],
    ]);
  });

  it('includes octaves on the same string', () => {
    const result = octavePositions(standard, pos(6, 0), [0, 12]);
    expect(result.map((r) => [`s${r.pos.string}f${r.pos.fret}`, r.octaves])).toEqual([
      ['s6f12', 1],
      ['s5f7', 1],
      ['s4f2', 1],
      ['s3f9', 2],
      ['s2f5', 2],
      ['s1f0', 2],
      ['s1f12', 3],
    ]);
  });

  it('counts octaves downward too', () => {
    const result = octavePositions(standard, pos(1, 5), [0, 5]);
    expect(result.map((r) => [`s${r.pos.string}f${r.pos.fret}`, r.octaves])).toEqual([
      ['s6f5', -2],
      ['s5f0', -2],
      ['s3f2', -1],
    ]);
  });
});
