import { describe, expect, it } from 'vitest';
import { TUNINGS, chroma, noteAt } from '../../theory';
import { isChoiceQuestion, isTapQuestion, type Question } from '../generators';
import { createRng } from '../rng';
import {
  REVIEW_DIFFICULTY,
  formatItemId,
  itemCall,
  itemQuestion,
  itemTuning,
  parseItemId,
  type ItemRef,
} from './items';

// docs/PLAN.md F12.2: tuning-scoped item ids ("note:facgce:s6f5", "interval:M3", "key:G:IV")
// and the generator call each one parses back to.

const rng = () => createRng(7);
const ask = (id: string, tuning = TUNINGS.standard): Question => {
  const q = itemQuestion(id, tuning, rng());
  if (!q) throw new Error(`no question for ${id}`);
  return q;
};

describe('parseItemId', () => {
  it.each<[string, ItemRef]>([
    ['note:facgce:s6f5', { kind: 'note', tuning: 'facgce', pos: { string: 6, fret: 5 } }],
    ['note:standard:s1f0', { kind: 'note', tuning: 'standard', pos: { string: 1, fret: 0 } }],
    ['note:dropD:s4f24', { kind: 'note', tuning: 'dropD', pos: { string: 4, fret: 24 } }],
    ['interval:M3', { kind: 'interval', interval: 'M3' }],
    ['interval:P8', { kind: 'interval', interval: 'P8' }],
    ['key:G:IV', { kind: 'keyChord', tonic: 'G', mode: 'major', numeral: 'IV' }],
    ['key:Em:iv', { kind: 'keyChord', tonic: 'E', mode: 'minor', numeral: 'iv' }],
    ['key:Bbm:VII7', { kind: 'keyChord', tonic: 'Bb', mode: 'minor', numeral: 'VII7' }],
    ['key:C:bVI', { kind: 'keyChord', tonic: 'C', mode: 'major', numeral: 'bVI' }],
    ['key:F#:vii°', { kind: 'keyChord', tonic: 'F#', mode: 'major', numeral: 'vii°' }],
    [
      'scaleDegree:A:minorPent:b3',
      { kind: 'scaleDegree', root: 'A', scale: 'minorPent', degree: 'b3' },
    ],
    ['scaleDegree:G:major:5', { kind: 'scaleDegree', root: 'G', scale: 'major', degree: '5' }],
    ['shape:dropD:power:D', { kind: 'shape', tuning: 'dropD', shape: 'power', root: 'D' }],
    [
      'shape:standard:octave:F#',
      { kind: 'shape', tuning: 'standard', shape: 'octave', root: 'F#' },
    ],
  ])('reads %s', (id, ref) => {
    expect(parseItemId(id)).toEqual(ref);
  });

  it.each([
    '',
    'note',
    'chord:Am',
    'note:standard',
    'note:open:s6f5', // no such tuning
    'note:standard:s7f5', // no string 7
    'note:standard:s0f5',
    'note:standard:s6f25', // past the last fret
    'note:standard:s6f-1',
    'note:standard:6f5',
    'note:standard:s6f5:x', // a part too many
    'note:standard:s06f5', // one spelling per position
    'interval:M9',
    'interval:',
    'key:G#:IV', // G# major has no key signature
    'key:G:XI',
    'key:Am:bVI', // borrowed chords are for major keys
    'key:Hm:i',
    'scaleDegree:A:minorPent:2', // the minor pentatonic has no 2
    'scaleDegree:A:bebop:1',
    'scaleDegree:H:major:1',
    'shape:standard:triad:C',
    'shape:standard:power:H',
    'shape:power:E', // no tuning
    'shape:open:power:E',
    'note:standard:xs6f5', // junk around the position
    'note:standard:s6f5x',
    'interval:M3:x', // a part too many, for every kind
    'scaleDegree:G:major:5:x',
    'key:G:IV:x',
    'shape:dropD:power:D:x',
  ])('turns down %j', (id) => {
    expect(parseItemId(id)).toBeNull();
  });
});

describe('formatItemId', () => {
  it('writes the ids the generators write', () => {
    expect(formatItemId({ kind: 'note', tuning: 'facgce', pos: { string: 6, fret: 5 } })).toBe(
      'note:facgce:s6f5',
    );
    expect(formatItemId({ kind: 'interval', interval: 'M3' })).toBe('interval:M3');
    expect(formatItemId({ kind: 'keyChord', tonic: 'G', mode: 'major', numeral: 'IV' })).toBe(
      'key:G:IV',
    );
    expect(formatItemId({ kind: 'keyChord', tonic: 'A', mode: 'minor', numeral: 'v' })).toBe(
      'key:Am:v',
    );
    expect(formatItemId({ kind: 'scaleDegree', root: 'A', scale: 'minorPent', degree: 'b3' })).toBe(
      'scaleDegree:A:minorPent:b3',
    );
    expect(formatItemId({ kind: 'shape', tuning: 'dropD', shape: 'power', root: 'D' })).toBe(
      'shape:dropD:power:D',
    );
  });
});

describe('itemTuning', () => {
  it('is the tuning in a note or shape id, and null for facts that hold in any tuning', () => {
    expect(itemTuning('note:facgce:s6f5')).toBe('facgce');
    expect(itemTuning('shape:dropD:power:D')).toBe('dropD');
    expect(itemTuning('interval:M3')).toBeNull();
    expect(itemTuning('key:G:IV')).toBeNull();
    expect(itemTuning('scaleDegree:G:major:5')).toBeNull();
    expect(itemTuning('nonsense')).toBeNull();
  });
});

describe('itemCall', () => {
  it('pins a note item to its one string and fret', () => {
    const ref = parseItemId('note:standard:s6f5')!;
    expect(itemCall(ref)).toEqual({
      generator: 'nameNote',
      params: { strings: [6], frets: [5, 5], oneString: false, naturalsOnly: false },
    });
  });

  it('pins an interval item to its interval', () => {
    const call = itemCall(parseItemId('interval:M3')!);
    expect(['buildInterval', 'nameInterval']).toContain(call.generator);
    expect(call.params).toMatchObject({ intervals: ['M3'], crossing: 'any' });
  });

  it('pins a key item to its key and numeral, with 7ths or borrowed chords only when needed', () => {
    expect(itemCall(parseItemId('key:G:IV')!).params).toMatchObject({
      modes: ['major'],
      tonics: ['G'],
      numerals: ['IV'],
      sevenths: false,
      borrowed: false,
    });
    expect(itemCall(parseItemId('key:Am:VII7')!).params).toMatchObject({
      modes: ['minor'],
      tonics: ['A'],
      sevenths: true,
    });
    expect(itemCall(parseItemId('key:C:bVII')!).params).toMatchObject({ borrowed: true });
  });

  it('pins a scale degree item to its root, scale and step', () => {
    expect(itemCall(parseItemId('scaleDegree:A:minorPent:b3')!)).toEqual({
      generator: 'scaleDegree',
      params: { roots: ['A'], scales: ['minorPent'], degrees: [2], ask: 'both' },
    });
  });

  it('pins a shape item to its shape and root', () => {
    const call = itemCall(parseItemId('shape:dropD:power:D')!);
    expect(call.generator).toBe('placeShape');
    expect(call.params).toMatchObject({ shape: 'power', roots: ['D'] });
  });
});

describe('itemQuestion', () => {
  it('asks the note at the item position, in the item tuning', () => {
    const q = ask('note:facgce:s6f5', TUNINGS.standard);
    if (!isChoiceQuestion(q)) throw new Error(q.type);
    expect(q.srsItemId).toBe('note:facgce:s6f5');
    expect(q.payload.board).toMatchObject({ tuning: 'facgce', shown: [{ string: 6, fret: 5 }] });
    const named = q.payload.options[q.answer]! as Parameters<typeof chroma>[0];
    expect(chroma(named)).toBe(chroma(noteAt(TUNINGS.facgce, { string: 6, fret: 5 }).pc));
  });

  it('asks an interval item in the tuning played now', () => {
    const q = ask('interval:P5', TUNINGS.dropD);
    expect(q.srsItemId).toBe('interval:P5');
    expect(q.type === 'buildInterval' || q.type === 'nameInterval').toBe(true);
    if (isTapQuestion(q)) expect(q.payload.board.tuning).toBe('dropD');
  });

  it('asks a key item about its chord', () => {
    const q = ask('key:Em:iv');
    expect(q).toMatchObject({ type: 'keyQuestion', srsItemId: 'key:Em:iv' });
    expect(q.prompt).toMatch(/E minor/);
  });

  it('asks a scale degree item', () => {
    expect(ask('scaleDegree:A:minorPent:b3')).toMatchObject({
      type: 'multipleChoice',
      srsItemId: 'scaleDegree:A:minorPent:b3',
    });
  });

  it('asks a shape item in its tuning', () => {
    const q = ask('shape:dropD:power:D');
    if (q.type !== 'placeShape') throw new Error(q.type);
    expect(q.srsItemId).toBe('shape:dropD:power:D');
    expect(q.payload.board.tuning).toBe('dropD');
  });

  it(`asks at difficulty ${REVIEW_DIFFICULTY}`, () => {
    expect(ask('interval:M3').difficulty).toBe(REVIEW_DIFFICULTY);
  });

  it('is null for an id it cannot read', () => {
    expect(itemQuestion('chord:Am', TUNINGS.standard, rng())).toBeNull();
  });

  it('is the same question for the same seed', () => {
    expect(itemQuestion('interval:M3', TUNINGS.standard, createRng(3))).toEqual(
      itemQuestion('interval:M3', TUNINGS.standard, createRng(3)),
    );
  });
});
