import { describe, expect, it } from 'vitest';
import type { SrsItem } from '../../storage';
import { TUNINGS } from '../../theory';
import {
  createReview,
  reviewProgress,
  reviewReducer,
  reviewSummary,
  type ReviewState,
} from './review';
import { REFILL_MIN_BOX, REVIEW_SIZE, dueCount, refillItems, reviewItems } from './select';

// docs/PLAN.md F12.3 and section 5: a review is every due item, then the weakest ones, up to 15.
// Only items of the tuning played now come up (notes and shapes carry theirs in the id).

const NOW = new Date('2026-12-08T15:00:00.000Z');
const earlier = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();
const later = (days: number) => new Date(NOW.getTime() + days * 86_400_000).toISOString();

let n = 0;
function item(patch: Partial<SrsItem> = {}): SrsItem {
  n += 1;
  return {
    id: `note:standard:s6f${n % 25}`,
    kind: 'note',
    box: 2,
    due: later(3),
    seen: 4,
    correct: 3,
    lastAt: earlier(1),
    updatedAt: earlier(1),
    ...patch,
  };
}
const ids = (items: SrsItem[]) => items.map((i) => i.id);

describe('dueCount', () => {
  it('counts the items whose due time has come', () => {
    const items = [
      item({ id: 'note:standard:s6f1', due: earlier(2) }),
      item({ id: 'note:standard:s6f2', due: NOW.toISOString() }),
      item({ id: 'note:standard:s6f3', due: later(1) }),
    ];
    expect(dueCount(items, 'standard', NOW)).toBe(2);
  });

  it('leaves out notes and shapes of another tuning, and ids it cannot read', () => {
    const items = [
      item({ id: 'note:standard:s6f1', due: earlier(1) }),
      item({ id: 'note:facgce:s6f1', due: earlier(1) }),
      item({ id: 'shape:dropD:power:D', kind: 'shape', due: earlier(1) }),
      item({ id: 'interval:M3', kind: 'interval', due: earlier(1) }),
      item({ id: 'chord:Am', due: earlier(1) }),
    ];
    expect(dueCount(items, 'standard', NOW)).toBe(2);
    expect(dueCount(items, 'facgce', NOW)).toBe(2);
    expect(dueCount(items, 'dropD', NOW)).toBe(2);
  });

  it('is 0 with no items', () => {
    expect(dueCount([], 'standard', NOW)).toBe(0);
  });
});

describe('reviewItems', () => {
  it(`is ${REVIEW_SIZE} at most`, () => {
    expect(REVIEW_SIZE).toBe(15);
    const many = Array.from({ length: 40 }, (_, i) =>
      item({ id: `note:standard:s${(i % 6) + 1}f${Math.floor(i / 6)}`, due: earlier(1) }),
    );
    expect(reviewItems(many, 'standard', NOW)).toHaveLength(15);
  });

  it('starts with the due items, oldest due first', () => {
    const items = [
      item({ id: 'interval:M3', kind: 'interval', due: earlier(1) }),
      item({ id: 'interval:P5', kind: 'interval', due: earlier(5) }),
      item({ id: 'interval:P4', kind: 'interval', due: later(1), correct: 0 }),
    ];
    expect(ids(reviewItems(items, 'standard', NOW)).slice(0, 2)).toEqual([
      'interval:P5',
      'interval:M3',
    ]);
  });

  it('fills up with the weakest of the rest: lowest share right first', () => {
    const items = [
      item({ id: 'interval:M3', kind: 'interval', due: earlier(1) }),
      item({ id: 'interval:P5', kind: 'interval', seen: 10, correct: 9 }),
      item({ id: 'interval:P4', kind: 'interval', seen: 10, correct: 2 }),
      item({ id: 'interval:m3', kind: 'interval', seen: 4, correct: 2 }),
    ];
    expect(ids(reviewItems(items, 'standard', NOW))).toEqual([
      'interval:M3',
      'interval:P4',
      'interval:m3',
      'interval:P5',
    ]);
  });

  it('breaks a tie in accuracy by the lower box, then the earlier due date', () => {
    const items = [
      item({ id: 'interval:P5', kind: 'interval', box: 3, due: later(2) }),
      item({ id: 'interval:P4', kind: 'interval', box: 1, due: later(5) }),
      item({ id: 'interval:m3', kind: 'interval', box: 3, due: later(1) }),
    ];
    expect(ids(reviewItems(items, 'standard', NOW))).toEqual([
      'interval:P4',
      'interval:m3',
      'interval:P5',
    ]);
  });

  it('counts an item never answered as the weakest', () => {
    // The never-answered one sorts after the other by id, so only its accuracy can put it first.
    const items = [
      item({ id: 'interval:M3', kind: 'interval', seen: 3, correct: 1 }),
      item({ id: 'interval:P4', kind: 'interval', seen: 0, correct: 0 }),
    ];
    expect(ids(reviewItems(items, 'standard', NOW))[0]).toBe('interval:P4');
  });

  it('puts ties in id order, so the same items always make the same review', () => {
    const items = ['interval:P5', 'interval:M3', 'interval:P4'].map((id) =>
      item({ id, kind: 'interval' }),
    );
    expect(ids(reviewItems(items, 'standard', NOW))).toEqual([
      'interval:M3',
      'interval:P4',
      'interval:P5',
    ]);
  });

  it('asks an item with an unreadable due date first', () => {
    const items = [
      item({ id: 'interval:M3', kind: 'interval', due: earlier(30) }),
      item({ id: 'interval:P5', kind: 'interval', due: 'not a date' }),
    ];
    expect(ids(reviewItems(items, 'standard', NOW))).toEqual(['interval:P5', 'interval:M3']);
  });

  it('takes the due ones only when there are more than 15', () => {
    const due = Array.from({ length: 16 }, (_, i) =>
      item({ id: `note:standard:s${(i % 6) + 1}f${Math.floor(i / 6)}`, due: earlier(1) }),
    );
    const weak = item({ id: 'interval:P4', kind: 'interval', correct: 0 });
    expect(ids(reviewItems([...due, weak], 'standard', NOW))).not.toContain('interval:P4');
  });

  it('only has items of the tuning played now', () => {
    const items = [
      item({ id: 'note:standard:s6f1', due: earlier(1) }),
      item({ id: 'note:dropD:s6f1', due: earlier(1) }),
    ];
    expect(ids(reviewItems(items, 'dropD', NOW))).toEqual(['note:dropD:s6f1']);
  });
});

describe('refillItems', () => {
  it('picks the strongest items answered right at least once, highest box first', () => {
    const items = [
      item({ id: 'interval:M3', kind: 'interval', box: 1 }),
      item({ id: 'interval:P5', kind: 'interval', box: 4 }),
      item({ id: 'interval:P4', kind: 'interval', box: 3 }),
      item({ id: 'interval:m3', kind: 'interval', box: 5, correct: 0 }),
      item({ id: 'interval:m2', kind: 'interval', box: 0 }),
    ];
    expect(REFILL_MIN_BOX).toBe(1);
    expect(ids(refillItems(items, 'standard', 5))).toEqual([
      'interval:P5',
      'interval:P4',
      'interval:M3',
    ]);
  });

  it('breaks a tie in box by the higher share right', () => {
    const items = [
      item({ id: 'interval:P5', kind: 'interval', box: 2, seen: 4, correct: 2 }),
      item({ id: 'interval:P4', kind: 'interval', box: 2, seen: 4, correct: 4 }),
    ];
    expect(ids(refillItems(items, 'standard', 5))).toEqual(['interval:P4', 'interval:P5']);
  });

  it('puts ties in id order', () => {
    const items = ['interval:P5', 'interval:M3', 'interval:P4'].map((id) =>
      item({ id, kind: 'interval' }),
    );
    expect(ids(refillItems(items, 'standard', 5))).toEqual([
      'interval:M3',
      'interval:P4',
      'interval:P5',
    ]);
  });

  it('takes as many as asked for, from the tuning played now', () => {
    const items = [
      item({ id: 'note:facgce:s6f1', box: 5 }),
      item({ id: 'note:standard:s6f1', box: 4 }),
      item({ id: 'note:standard:s6f2', box: 3 }),
      item({ id: 'note:standard:s6f3', box: 2 }),
    ];
    expect(ids(refillItems(items, 'standard', 2))).toEqual([
      'note:standard:s6f1',
      'note:standard:s6f2',
    ]);
  });
});

describe('a review run', () => {
  const items = [
    item({ id: 'note:standard:s6f5', due: earlier(1) }),
    item({ id: 'interval:P5', kind: 'interval', due: earlier(2) }),
    item({ id: 'key:G:IV', kind: 'keyChord', due: later(1), correct: 0 }),
  ];
  const start = (): ReviewState =>
    createReview({ items, tuning: TUNINGS.standard, seed: 4, now: NOW, startedAt: 1000 });

  it('asks one question per item, in review order', () => {
    const s = start();
    expect(s.questions.map((q) => q.srsItemId)).toEqual([
      'interval:P5',
      'note:standard:s6f5',
      'key:G:IV',
    ]);
    expect(s.items.map((i) => i.id)).toEqual(['interval:P5', 'note:standard:s6f5', 'key:G:IV']);
    expect(s).toMatchObject({ phase: 'question', index: 0, pending: null, answers: [] });
  });

  it('is the same run for the same seed', () => {
    expect(start()).toEqual(start());
  });

  it('skips an item whose question cannot be built', () => {
    const odd = item({ id: 'scaleDegree:Cbb:locrian:b5', kind: 'scaleDegree', due: earlier(9) });
    const s = createReview({
      items: [odd, ...items],
      tuning: TUNINGS.standard,
      seed: 4,
      now: NOW,
      startedAt: 0,
    });
    expect(s.questions).toHaveLength(3);
    expect(s.items.map((i) => i.id)).not.toContain(odd.id);
  });

  it('has nothing to ask with no items: it opens on the results', () => {
    const s = createReview({
      items: [],
      tuning: TUNINGS.standard,
      seed: 1,
      now: NOW,
      startedAt: 0,
    });
    expect(s.phase).toBe('results');
    expect(s.questions).toEqual([]);
  });

  it('records an answer, then Continue moves on', () => {
    let s = start();
    s = reviewReducer(s, { type: 'answer', correct: true, ms: 1500, at: 2500 });
    expect(s.pending).toEqual({ correct: true });
    expect(s.answers).toEqual([
      { question: s.questions[0], item: s.items[0], correct: true, ms: 1500, at: 2500 },
    ]);
    // A second answer before Continue changes nothing.
    expect(reviewReducer(s, { type: 'answer', correct: false, ms: 1, at: 2600 })).toBe(s);
    s = reviewReducer(s, { type: 'continue', at: 3000 });
    expect(s).toMatchObject({ index: 1, pending: null, phase: 'question' });
  });

  it('ignores Continue with no answer pending', () => {
    const s = start();
    expect(reviewReducer(s, { type: 'continue', at: 1 })).toBe(s);
  });

  it('ends after the last item, and the summary pays 1 XP per right answer', () => {
    let s = start();
    for (const correct of [true, false, true]) {
      s = reviewReducer(s, { type: 'answer', correct, ms: 100, at: 2000 });
      s = reviewReducer(s, { type: 'continue', at: 4000 });
    }
    expect(s).toMatchObject({ phase: 'results', finishedAt: 4000 });
    expect(reviewSummary(s)).toEqual({ answered: 3, correct: 2, accuracy: 2 / 3, xp: 2, ms: 3000 });
  });

  it('can end at any time, and then ignores what comes after', () => {
    let s = start();
    s = reviewReducer(s, { type: 'answer', correct: true, ms: 100, at: 2000 });
    s = reviewReducer(s, { type: 'end', at: 2500 });
    expect(s).toMatchObject({ phase: 'results', finishedAt: 2500, pending: null });
    expect(reviewReducer(s, { type: 'answer', correct: true, ms: 1, at: 3000 })).toBe(s);
    expect(reviewSummary(s)).toMatchObject({ answered: 1, correct: 1, xp: 1, ms: 1500 });
  });

  it('reports how far through it is', () => {
    let s = start();
    expect(reviewProgress(s)).toBe(0);
    s = reviewReducer(s, { type: 'answer', correct: true, ms: 100, at: 2000 });
    expect(reviewProgress(s)).toBeCloseTo(1 / 3);
    s = reviewReducer(s, { type: 'continue', at: 2000 });
    expect(reviewProgress(s)).toBeCloseTo(1 / 3);
  });
});
