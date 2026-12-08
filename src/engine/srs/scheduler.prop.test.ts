import { fc, test } from '@fast-check/vitest';
import { describe, expect } from 'vitest';
import type { SrsItem } from '../../storage';
import { leitner } from './scheduler';

// docs/PLAN.md F12.1 and section 10: the box always stays in 0..5, and after a right answer the
// item is due later than now, whatever the box, kind, speed or time of day.

const KINDS = ['note', 'interval', 'scaleDegree', 'keyChord', 'shape'] as const;
const BOXES = [0, 1, 2, 3, 4, 5] as const;

const itemArb: fc.Arbitrary<SrsItem> = fc.record({
  id: fc.constant('note:standard:s6f5'),
  kind: fc.constantFrom(...KINDS),
  box: fc.constantFrom(...BOXES),
  due: fc.constant('2026-01-01T00:00:00.000Z'),
  seen: fc.nat(1000),
  correct: fc.nat(1000),
  lastAt: fc.constant('2026-01-01T00:00:00.000Z'),
  updatedAt: fc.constant('2026-01-01T00:00:00.000Z'),
});

// 2000 to 2100, any minute of the day.
const nowArb = fc.date({
  min: new Date(2000, 0, 1),
  max: new Date(2100, 0, 1),
  noInvalidDate: true,
});
const msArb = fc.nat(60_000);

describe('the Leitner scheduler', () => {
  test.prop([itemArb, fc.boolean(), msArb, nowArb])(
    'keeps the box in 0..5',
    (item, correct, ms, now) => {
      const { box } = leitner.answer(item, { correct, ms }, now);
      expect(BOXES).toContain(box);
    },
  );

  test.prop([itemArb, msArb, nowArb])('makes a right answer due in the future', (item, ms, now) => {
    const next = leitner.answer(item, { correct: true, ms }, now);
    expect(new Date(next.due).getTime()).toBeGreaterThan(now.getTime());
    expect(leitner.isDue(next, now)).toBe(false);
  });

  test.prop([itemArb, fc.boolean(), msArb, nowArb])(
    'never moves a right answer down or a wrong one anywhere but box 1',
    (item, correct, ms, now) => {
      const { box } = leitner.answer(item, { correct, ms }, now);
      if (correct) expect(box).toBeGreaterThanOrEqual(Math.min(5, item.box + 1));
      else expect(box).toBe(1);
    },
  );
});
