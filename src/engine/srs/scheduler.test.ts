import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SrsItem } from '../../storage';
import { FAST_ANSWER_MS, LEITNER_DAYS, dueAt, leitner } from './scheduler';

// docs/PLAN.md F12.1 and section 5 (SRS): boxes 0 to 5 with intervals of 0, 1, 3, 7, 16 and 35
// days. Right moves up a box, wrong goes back to box 1, a fast right answer on a note item skips a
// box. Due dates are local days, so the clock and the time zone are pinned in every test.

const realTz = process.env.TZ;

function inZone(tz: string) {
  process.env.TZ = tz;
}

/** A local wall-clock time in the current zone, set as the system time and returned. */
function at(y: number, m: number, d: number, h = 12, min = 0): Date {
  vi.setSystemTime(new Date(y, m - 1, d, h, min));
  return new Date();
}

/** Local midnight at the start of this day, as stored. */
const midnight = (y: number, m: number, d: number) => new Date(y, m - 1, d).toISOString();

function item(patch: Partial<SrsItem> = {}): SrsItem {
  const t = '2026-12-01T12:00:00.000Z';
  return {
    id: 'note:standard:s6f5',
    kind: 'note',
    box: 0,
    due: t,
    seen: 1,
    correct: 1,
    lastAt: t,
    updatedAt: t,
    ...patch,
  };
}

const slow = (correct: boolean) => ({ correct, ms: FAST_ANSWER_MS + 500 });

beforeEach(() => {
  vi.useFakeTimers();
  inZone('America/Bogota');
});

afterEach(() => {
  vi.useRealTimers();
  if (realTz === undefined) delete process.env.TZ;
  else process.env.TZ = realTz;
});

describe('the Leitner intervals', () => {
  it('are 0, 1, 3, 7, 16 and 35 days for boxes 0 to 5', () => {
    expect(LEITNER_DAYS).toEqual([0, 1, 3, 7, 16, 35]);
  });

  it('counts an answer under 2 seconds as fast', () => {
    expect(FAST_ANSWER_MS).toBe(2000);
  });
});

describe('promotion', () => {
  it('moves a right answer up one box', () => {
    const now = at(2026, 12, 8, 15);
    for (const box of [0, 1, 2, 3, 4] as const) {
      expect(leitner.answer(item({ box }), slow(true), now).box).toBe(box + 1);
    }
  });

  it('keeps box 5 at 5', () => {
    const now = at(2026, 12, 8, 15);
    expect(leitner.answer(item({ box: 5 }), slow(true), now).box).toBe(5);
  });

  it('counts the answer as seen and right, at now', () => {
    const now = at(2026, 12, 8, 15);
    const next = leitner.answer(item({ seen: 4, correct: 2 }), slow(true), now);
    expect(next).toMatchObject({ seen: 5, correct: 3, lastAt: now.toISOString() });
  });

  it('keeps the id, the kind and updatedAt (the repository stamps that)', () => {
    const now = at(2026, 12, 8, 15);
    const before = item({ id: 'interval:M3', kind: 'interval', updatedAt: 'then' });
    const next = leitner.answer(before, slow(true), now);
    expect(next).toMatchObject({ id: 'interval:M3', kind: 'interval', updatedAt: 'then' });
  });

  it('never changes the item it was given', () => {
    const now = at(2026, 12, 8, 15);
    const before = item({ box: 2 });
    const copy = { ...before };
    leitner.answer(before, slow(false), now);
    expect(before).toEqual(copy);
  });
});

describe('demotion', () => {
  it('sends a wrong answer back to box 1 from any box', () => {
    const now = at(2026, 12, 8, 15);
    for (const box of [0, 1, 2, 3, 4, 5] as const) {
      expect(leitner.answer(item({ box }), slow(false), now).box).toBe(1);
    }
  });

  it('counts a wrong answer as seen, not right', () => {
    const now = at(2026, 12, 8, 15);
    const next = leitner.answer(item({ seen: 4, correct: 2 }), slow(false), now);
    expect(next).toMatchObject({ seen: 5, correct: 2 });
  });

  it('makes a wrong answer due tomorrow', () => {
    const now = at(2026, 12, 8, 23, 59);
    expect(leitner.answer(item({ box: 4 }), slow(false), now).due).toBe(midnight(2026, 12, 9));
  });
});

describe('the fast-answer skip', () => {
  it('moves a fast right answer on a note item up two boxes', () => {
    const now = at(2026, 12, 8, 15);
    const next = leitner.answer(item({ box: 1 }), { correct: true, ms: 1999 }, now);
    expect(next.box).toBe(3);
  });

  it('needs the answer under 2 seconds: exactly 2 is not fast', () => {
    const now = at(2026, 12, 8, 15);
    const next = leitner.answer(item({ box: 1 }), { correct: true, ms: 2000 }, now);
    expect(next.box).toBe(2);
  });

  it('stops at box 5', () => {
    const now = at(2026, 12, 8, 15);
    expect(leitner.answer(item({ box: 4 }), { correct: true, ms: 500 }, now).box).toBe(5);
  });

  it('only skips for note items', () => {
    const now = at(2026, 12, 8, 15);
    for (const kind of ['interval', 'scaleDegree', 'keyChord', 'shape'] as const) {
      const next = leitner.answer(item({ kind, box: 1 }), { correct: true, ms: 500 }, now);
      expect(next.box, kind).toBe(2);
    }
  });

  it('never saves a fast wrong answer from box 1', () => {
    const now = at(2026, 12, 8, 15);
    expect(leitner.answer(item({ box: 3 }), { correct: false, ms: 500 }, now).box).toBe(1);
  });
});

describe('the due date', () => {
  it('is now in box 0 (same session)', () => {
    const now = at(2026, 12, 8, 15, 30);
    expect(dueAt(0, now)).toBe(now.toISOString());
  });

  it('is the start of the local day 1, 3, 7, 16 and 35 days later in boxes 1 to 5', () => {
    const now = at(2026, 12, 8, 15, 30);
    expect(dueAt(1, now)).toBe(midnight(2026, 12, 9));
    expect(dueAt(2, now)).toBe(midnight(2026, 12, 11));
    expect(dueAt(3, now)).toBe(midnight(2026, 12, 15));
    expect(dueAt(4, now)).toBe(midnight(2026, 12, 24));
    expect(dueAt(5, now)).toBe(midnight(2027, 1, 12));
  });

  it('counts local days: just before midnight, tomorrow starts a minute later', () => {
    const now = at(2026, 12, 8, 23, 59);
    const due = new Date(dueAt(1, now)).getTime();
    expect(due - now.getTime()).toBe(60_000);
  });

  it('follows the local day in another zone: the same instant is a later day in Tokyo', () => {
    // 2026-12-08 23:00 in Bogota is 2026-12-09 13:00 in Tokyo.
    const now = at(2026, 12, 8, 23);
    inZone('Asia/Tokyo');
    expect(dueAt(1, now)).toBe(new Date(2026, 11, 10).toISOString());
  });

  it('lands on local midnight across a DST change (New York, spring forward)', () => {
    inZone('America/New_York');
    // 2027-03-14 is 23 hours long in New York.
    const now = at(2027, 3, 13, 12);
    const due = new Date(dueAt(2, now));
    expect([due.getHours(), due.getMinutes(), due.getDate(), due.getMonth()]).toEqual([
      0, 0, 16, 2,
    ]);
  });

  it('lands on local midnight across a DST change (New York, fall back)', () => {
    inZone('America/New_York');
    // 2026-11-01 is 25 hours long in New York.
    const now = at(2026, 10, 31, 22);
    const due = new Date(dueAt(1, now));
    expect([due.getHours(), due.getDate(), due.getMonth()]).toEqual([0, 1, 10]);
  });

  it('sets the item due from its new box', () => {
    const now = at(2026, 12, 8, 15);
    expect(leitner.answer(item({ box: 2 }), slow(true), now).due).toBe(midnight(2026, 12, 15));
  });
});

describe('isDue', () => {
  it('is true once the due time has come, and not before', () => {
    const now = at(2026, 12, 8, 15);
    const due = item({ due: now.toISOString() });
    expect(leitner.isDue(due, now)).toBe(true);
    expect(leitner.isDue(due, new Date(now.getTime() - 1))).toBe(false);
    expect(leitner.isDue(due, new Date(now.getTime() + 1))).toBe(true);
  });

  it('makes an item answered right today due again only on a later day', () => {
    const now = at(2026, 12, 8, 9);
    const next = leitner.answer(item({ box: 0 }), slow(true), now);
    expect(leitner.isDue(next, at(2026, 12, 8, 23, 59))).toBe(false);
    expect(leitner.isDue(next, at(2026, 12, 9, 0, 0))).toBe(true);
  });

  it('treats an unreadable due date as due, so the item is not lost', () => {
    const now = at(2026, 12, 8, 15);
    expect(leitner.isDue(item({ due: 'not a date' }), now)).toBe(true);
  });
});
