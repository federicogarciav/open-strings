import { beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { LocalStorageAdapter } from './adapter';
import { MemoryStorage } from './memoryStorage';
import {
  ATTEMPT_CAP,
  AttemptLog,
  JamRepo,
  KEYS,
  ProgressRepo,
  SettingsRepo,
  SrsRepo,
  type NewAttempt,
} from './repos';
import {
  EPOCH,
  SCHEMA_VERSION,
  defaultJam,
  defaultProgress,
  defaultSettings,
  type Jam,
  type Settings,
  type SrsItem,
} from './schema';

const NOW = '2026-12-06T12:00:00.000Z';
const clock = () => new Date(NOW);

let storage: MemoryStorage;
let adapter: LocalStorageAdapter;

beforeEach(() => {
  storage = new MemoryStorage();
  adapter = new LocalStorageAdapter(storage);
});

const quotaError = () => new DOMException('The quota has been exceeded.', 'QuotaExceededError');
const failWrites = () =>
  vi.spyOn(storage, 'setItem').mockImplementation(() => {
    throw quotaError();
  });
const stored = (key: string): unknown => JSON.parse(storage.getItem(key) ?? 'null');

describe('keys', () => {
  it('are namespaced under os:v1:', () => {
    expect(KEYS).toEqual({
      progress: 'os:v1:progress',
      settings: 'os:v1:settings',
      srs: 'os:v1:srs',
      attempts: 'os:v1:attempts',
      jam: 'os:v1:jam',
    });
  });
});

describe('defaults', () => {
  it('settings: standard tuning, degrees, sound on with the clean guitar', () => {
    expect(defaultSettings()).toEqual({
      tuning: 'standard',
      labels: 'degrees',
      sound: true,
      guitarSound: 'clean',
      volume: 0.8,
      accidentals: 'auto',
      fretCount: 22,
      reduceMotion: false,
      updatedAt: EPOCH,
    });
  });

  it('progress: nothing done, full hearts, 20 XP goal (section 5)', () => {
    expect(defaultProgress()).toEqual({
      schemaVersion: SCHEMA_VERSION,
      completedLessons: {},
      xp: { total: 0, byDay: {} },
      streak: { current: 0, longest: 0, lastActiveDay: '', freezes: 0 },
      hearts: { current: 5, max: 5, lastRefillDay: '' },
      dailyGoalXp: 20,
      updatedAt: EPOCH,
    });
    expect(SCHEMA_VERSION).toBe(1);
  });

  it('are fresh objects each time', () => {
    const a = defaultProgress();
    a.xp.byDay['2026-12-06'] = 5;
    expect(defaultProgress().xp.byDay).toEqual({});
  });
});

type RecordRepo<T> = {
  load(): Promise<T>;
  save(value: T): Promise<{ value: T; saved: boolean }>;
  replace(value: T): Promise<boolean>;
};

function recordRepoTests<T extends { updatedAt: string }>(
  name: 'settings' | 'progress' | 'jam',
  makeRepo: () => RecordRepo<T>,
  defaults: () => T,
) {
  const key = KEYS[name];

  it('loads defaults from empty storage', async () => {
    expect(await makeRepo().load()).toEqual(defaults());
  });

  it('falls back to defaults on corrupt JSON', async () => {
    storage.setItem(key, '{"tuning": "dropD"');
    expect(await makeRepo().load()).toEqual(defaults());
  });

  it('falls back to defaults when the stored value is not an object', async () => {
    storage.setItem(key, '"hello"');
    expect(await makeRepo().load()).toEqual(defaults());
    storage.setItem(key, '[1,2]');
    expect(await makeRepo().load()).toEqual(defaults());
  });

  it('save stamps updatedAt from the clock and persists under its key', async () => {
    const repo = makeRepo();
    const { value, saved } = await repo.save(defaults());
    expect(saved).toBe(true);
    expect(value).toEqual({ ...defaults(), updatedAt: NOW });
    expect(stored(key)).toEqual(value);
    expect(await makeRepo().load()).toEqual(value);
  });

  it('handles a full storage: save reports it and does not throw', async () => {
    const repo = makeRepo();
    failWrites();
    const { value, saved } = await repo.save(defaults());
    expect(saved).toBe(false);
    expect(value.updatedAt).toBe(NOW);
    expect(storage.getItem(key)).toBeNull();
  });

  it('replace writes the value as given, without restamping', async () => {
    const value = { ...defaults(), updatedAt: '2026-01-01T00:00:00.000Z' };
    expect(await makeRepo().replace(value)).toBe(true);
    expect(stored(key)).toEqual(value);
  });
}

describe('settings repo', () =>
  recordRepoTests('settings', () => new SettingsRepo(adapter, clock), defaultSettings));
describe('progress repo', () =>
  recordRepoTests('progress', () => new ProgressRepo(adapter, clock), defaultProgress));
describe('jam repo', () => recordRepoTests('jam', () => new JamRepo(adapter, clock), defaultJam));

describe('JamRepo', () => {
  const repo = () => new JamRepo(adapter, clock);
  const saved: Jam = {
    root: 'D',
    scale: 'phrygian',
    tuning: 'dropD',
    position: '3nps2',
    labels: 'names',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };

  it('defaults to E minor pentatonic in standard, whole neck, degrees', () => {
    expect(defaultJam()).toEqual({
      root: 'E',
      scale: 'minorPent',
      tuning: 'standard',
      position: 'all',
      labels: 'degrees',
      updatedAt: EPOCH,
    });
  });

  it('round-trips every field', async () => {
    storage.setItem(KEYS.jam, JSON.stringify(saved));
    expect(await repo().load()).toEqual(saved);
  });

  it.each([
    ['a root that is not a note', { root: 'H' }],
    ['a double flat root, which the scale map cannot spell', { root: 'Fbb' }],
    ['a root spelled past the 12 plain names', { root: 'B#' }],
    ['an unknown label mode', { labels: 'tab' }],
    ['an unknown scale', { scale: 'bebop' }],
    ['an unknown tuning', { tuning: 'banjo' }],
    ['a box past 5', { position: 'box6' }],
    ['a 3NPS area past 7', { position: '3nps8' }],
    ['an unknown position', { position: 'everywhere' }],
  ])('falls back to the defaults on %s', async (_, bad) => {
    storage.setItem(KEYS.jam, JSON.stringify({ ...saved, ...bad }));
    expect(await repo().load()).toEqual(defaultJam());
  });
});

describe('SettingsRepo', () => {
  const repo = () => new SettingsRepo(adapter, clock);
  const saved: Settings = {
    tuning: 'facgce',
    labels: 'none',
    sound: false,
    guitarSound: 'highGain',
    volume: 0.3,
    accidentals: 'flats',
    fretCount: 24,
    reduceMotion: true,
    updatedAt: '2026-12-01T00:00:00.000Z',
  };

  it('round-trips every field', async () => {
    storage.setItem(KEYS.settings, JSON.stringify(saved));
    expect(await repo().load()).toEqual(saved);
  });

  it('keeps valid fields and fills a missing one from the defaults', async () => {
    const withoutVolume: Partial<Settings> = { ...saved };
    delete withoutVolume.volume;
    storage.setItem(KEYS.settings, JSON.stringify(withoutVolume));
    expect(await repo().load()).toEqual({ ...saved, volume: defaultSettings().volume });
  });

  it.each([
    ['an unknown tuning', { tuning: 'banjo' }],
    ['a volume above 1', { volume: 1.5 }],
    ['a fret count the app does not offer', { fretCount: 21 }],
    ['an unknown guitar sound', { guitarSound: 'crunch' }],
  ])('falls back to the defaults on %s', async (_, bad) => {
    storage.setItem(KEYS.settings, JSON.stringify({ ...saved, ...bad }));
    expect(await repo().load()).toEqual(defaultSettings());
  });

  it('drops unknown fields', async () => {
    storage.setItem(KEYS.settings, JSON.stringify({ ...saved, theme: 'dark' }));
    expect(await repo().load()).toEqual(saved);
  });
});

describe('ProgressRepo', () => {
  it('rejects hearts above the max and a daily goal not on the list', async () => {
    const repo = new ProgressRepo(adapter, clock);
    const base = { ...defaultProgress(), updatedAt: NOW };
    storage.setItem(
      KEYS.progress,
      JSON.stringify({ ...base, hearts: { ...base.hearts, current: 6 } }),
    );
    expect(await repo.load()).toEqual(defaultProgress());
    storage.setItem(KEYS.progress, JSON.stringify({ ...base, dailyGoalXp: 25 }));
    expect(await repo.load()).toEqual(defaultProgress());
  });

  it('keeps completed lessons and XP by day', async () => {
    const progress = {
      ...defaultProgress(),
      completedLessons: {
        'u1-l1': { firstAt: NOW, bestAccuracy: 0.8, timesDone: 1 },
      },
      xp: { total: 15, byDay: { '2026-12-06': 15 } },
      updatedAt: NOW,
    };
    storage.setItem(KEYS.progress, JSON.stringify(progress));
    expect(await new ProgressRepo(adapter, clock).load()).toEqual(progress);
  });
});

const item = (id: string, overrides: Partial<SrsItem> = {}): SrsItem => ({
  id,
  kind: 'note',
  box: 1,
  due: '2026-12-07T00:00:00.000Z',
  seen: 1,
  correct: 1,
  lastAt: '2026-12-06T10:00:00.000Z',
  updatedAt: '2026-12-06T10:00:00.000Z',
  ...overrides,
});

describe('SrsItem', () => {
  it('has the Leitner box as one of 0 to 5, as section 4 types it', () => {
    expectTypeOf<SrsItem['box']>().toEqualTypeOf<0 | 1 | 2 | 3 | 4 | 5>();
  });
});

describe('SrsRepo', () => {
  const repo = () => new SrsRepo(adapter, clock);

  it('is empty on empty or corrupt storage', async () => {
    expect(await repo().load()).toEqual([]);
    storage.setItem(KEYS.srs, 'not json');
    expect(await repo().load()).toEqual([]);
    storage.setItem(KEYS.srs, '{"a": 1}');
    expect(await repo().load()).toEqual([]);
  });

  it('upsert adds new items and replaces by id, stamping updatedAt', async () => {
    await repo().upsert([item('interval:M3'), item('note:standard:s6f5')]);
    const { saved } = await repo().upsert([item('interval:M3', { box: 3 })]);
    expect(saved).toBe(true);
    expect(await repo().load()).toEqual([
      item('interval:M3', { box: 3, updatedAt: NOW }),
      item('note:standard:s6f5', { updatedAt: NOW }),
    ]);
  });

  it('drops invalid items and keeps the rest', async () => {
    storage.setItem(
      KEYS.srs,
      JSON.stringify([item('a'), { ...item('b'), box: 9 }, { id: 'c' }, item('d')]),
    );
    expect((await repo().load()).map((i) => i.id)).toEqual(['a', 'd']);
  });

  it('handles a full storage on upsert', async () => {
    failWrites();
    expect((await repo().upsert([item('a')])).saved).toBe(false);
  });

  it('keeps every item when upserts overlap', async () => {
    await Promise.all([
      repo().upsert([item('a')]),
      repo().upsert([item('b')]),
      repo().upsert([item('c')]),
    ]);
    expect((await repo().load()).map((i) => i.id).sort()).toEqual(['a', 'b', 'c']);
  });
});

describe('AttemptLog', () => {
  let ids: number;
  const newId = () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`;
  const log = () => new AttemptLog(adapter, { newId });
  const attempt = (n: number): NewAttempt => ({
    at: NOW,
    questionType: 'findNote',
    srsItemId: `note:standard:s6f${n % 13}`,
    correct: n % 2 === 0,
    ms: 1000 + n,
    source: 'lesson',
  });

  beforeEach(() => {
    ids = 0;
  });

  it('is empty on empty or corrupt storage', async () => {
    expect(await log().list()).toEqual([]);
    storage.setItem(KEYS.attempts, '[{');
    expect(await log().list()).toEqual([]);
  });

  it('appends with a UUID, oldest first', async () => {
    const first = await log().append(attempt(1));
    const second = await log().append(attempt(2));
    expect(first).toEqual({ value: { id: newIdAt(1), ...attempt(1) }, saved: true });
    expect(second.value.id).toBe(newIdAt(2));
    expect(await log().list()).toEqual([first.value, second.value]);
  });

  it('gives every attempt a distinct real UUID by default', async () => {
    const plain = new AttemptLog(adapter);
    const a = await plain.append(attempt(1));
    const b = await plain.append(attempt(2));
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    expect(a.value.id).toMatch(uuid);
    expect(b.value.id).toMatch(uuid);
    expect(a.value.id).not.toBe(b.value.id);
  });

  it(`keeps only the last ${ATTEMPT_CAP} attempts`, async () => {
    expect(ATTEMPT_CAP).toBe(5000);
    const full = Array.from({ length: ATTEMPT_CAP }, (_, i) => ({ id: `old-${i}`, ...attempt(i) }));
    storage.setItem(KEYS.attempts, JSON.stringify(full));
    const { value } = await log().append(attempt(9));
    const list = await log().list();
    expect(list).toHaveLength(ATTEMPT_CAP);
    expect(list[0]!.id).toBe('old-1');
    expect(list.at(-1)).toEqual(value);
  });

  it('replace caps too, keeping the newest', async () => {
    const many = Array.from({ length: ATTEMPT_CAP + 3 }, (_, i) => ({
      id: `a-${i}`,
      ...attempt(i),
    }));
    expect(await log().replace(many)).toBe(true);
    const list = await log().list();
    expect(list).toHaveLength(ATTEMPT_CAP);
    expect(list[0]!.id).toBe('a-3');
  });

  it('when storage is full, drops the oldest half and tries again', async () => {
    const some = Array.from({ length: 10 }, (_, i) => ({ id: `old-${i}`, ...attempt(i) }));
    storage.setItem(KEYS.attempts, JSON.stringify(some));
    const setItem = storage.setItem.bind(storage);
    vi.spyOn(storage, 'setItem')
      .mockImplementationOnce(() => {
        throw quotaError();
      })
      .mockImplementation(setItem);
    const { value, saved } = await log().append(attempt(99));
    expect(saved).toBe(true);
    expect((await log().list()).map((a) => a.id)).toEqual([
      'old-6',
      'old-7',
      'old-8',
      'old-9',
      value.id,
    ]);
  });

  it('reports a failed save when even the trimmed log does not fit', async () => {
    failWrites();
    expect((await log().append(attempt(1))).saved).toBe(false);
  });

  it('drops invalid attempts on load', async () => {
    storage.setItem(
      KEYS.attempts,
      JSON.stringify([
        { id: 'a', ...attempt(1) },
        { id: 'b', ...attempt(2), source: 'quiz' },
        { id: 'c', ...attempt(3), ms: -1 },
      ]),
    );
    expect((await log().list()).map((a) => a.id)).toEqual(['a']);
  });

  it('keeps every attempt when appends overlap', async () => {
    await Promise.all([
      log().append(attempt(1)),
      log().append(attempt(2)),
      log().append(attempt(3)),
    ]);
    expect(await log().list()).toHaveLength(3);
  });
});

function newIdAt(n: number) {
  return `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
}
