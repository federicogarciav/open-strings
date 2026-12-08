import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalStorageAdapter } from '../adapter';
import { MemoryStorage } from '../memoryStorage';
import { AttemptLog, KEYS, ProgressRepo, SettingsRepo, SrsRepo } from '../repos';
import { SCHEMA_VERSION, defaultProgress, defaultSettings } from '../schema';
import { LEGACY_KEYS, MIGRATIONS, migrate, migrateStorage } from './index';

// Where the v0 parts end up. Records added since v1 (jam) have nothing to migrate.
const V1_KEYS = (Object.keys(LEGACY_KEYS) as (keyof typeof LEGACY_KEYS)[])
  .map((p) => KEYS[p])
  .sort();
const NOW = '2026-12-06T12:00:00.000Z';
const clock = () => new Date(NOW);

/** Storage as a v0 build left it: unversioned keys, no schemaVersion, no updatedAt. */
const V0: Record<string, unknown> = JSON.parse(
  readFileSync(new URL('./v0.fixture.json', import.meta.url), 'utf8'),
);

let storage: MemoryStorage;
let adapter: LocalStorageAdapter;

beforeEach(() => {
  storage = new MemoryStorage();
  adapter = new LocalStorageAdapter(storage);
});

const seedV0 = () => {
  for (const [key, value] of Object.entries(V0)) storage.setItem(key, JSON.stringify(value));
};
const allKeys = () => Array.from({ length: storage.length }, (_, i) => storage.key(i)!).sort();

describe('migrations list', () => {
  it('goes one version at a time up to the current schema', () => {
    expect(MIGRATIONS.map((m) => [m.from, m.to])).toEqual([[0, 1]]);
    expect(MIGRATIONS.at(-1)!.to).toBe(SCHEMA_VERSION);
  });

  it('knows the v0 keys', () => {
    expect(LEGACY_KEYS).toEqual({
      progress: 'os:progress',
      settings: 'os:settings',
      srs: 'os:srs',
      attempts: 'os:attempts',
    });
  });
});

describe('migrateStorage', () => {
  it('migrates the v0 fixture to v1', async () => {
    seedV0();
    expect(await migrateStorage(adapter, clock)).toEqual({ from: 0, to: 1 });

    // The v0 keys are gone and the data lives under os:v1:.
    expect(allKeys()).toEqual(V1_KEYS);

    const v0Progress = V0['os:progress'] as object;
    expect(await new ProgressRepo(adapter, clock).load()).toEqual({
      ...v0Progress,
      schemaVersion: 1,
      updatedAt: NOW,
    });
    expect(await new SettingsRepo(adapter, clock).load()).toEqual({
      ...(V0['os:settings'] as object),
      guitarSound: 'clean',
      updatedAt: NOW,
    });
    // An SRS item was last changed when it was last answered.
    expect(await new SrsRepo(adapter, clock).load()).toEqual([
      {
        ...(V0['os:srs'] as object[])[0],
        updatedAt: '2026-11-21T18:05:00.000Z',
      },
    ]);
    expect(await new AttemptLog(adapter).list()).toEqual(V0['os:attempts']);
  });

  it('does nothing on empty storage', async () => {
    expect(await migrateStorage(adapter, clock)).toBeNull();
    expect(allKeys()).toEqual([]);
  });

  it('leaves current data alone', async () => {
    const settings = { ...defaultSettings(), tuning: 'dropD', updatedAt: NOW };
    storage.setItem(KEYS.settings, JSON.stringify(settings));
    storage.setItem(KEYS.progress, JSON.stringify({ ...defaultProgress(), updatedAt: NOW }));
    expect(await migrateStorage(adapter, clock)).toBeNull();
    expect(JSON.parse(storage.getItem(KEYS.settings)!)).toEqual(settings);
  });

  it('migrates the parts it can read and drops a corrupt one', async () => {
    seedV0();
    storage.setItem('os:settings', '{"tuning":');
    expect(await migrateStorage(adapter, clock)).toEqual({ from: 0, to: 1 });
    expect(storage.getItem(KEYS.settings)).toBeNull();
    expect(await new SettingsRepo(adapter, clock).load()).toEqual(defaultSettings());
    expect((await new ProgressRepo(adapter, clock).load()).xp.total).toBe(45);
    expect(storage.getItem('os:settings')).toBeNull();
  });

  it('runs once: a second run finds nothing to do', async () => {
    seedV0();
    await migrateStorage(adapter, clock);
    expect(await migrateStorage(adapter, clock)).toBeNull();
  });
});

describe('migrate', () => {
  const v0Data = () => ({
    schemaVersion: 0,
    progress: V0['os:progress'],
    settings: V0['os:settings'],
    srs: V0['os:srs'],
    attempts: V0['os:attempts'],
  });

  it('brings v0 data to the current version', () => {
    const data = migrate(v0Data(), clock);
    expect(data.schemaVersion).toBe(SCHEMA_VERSION);
    expect((data.progress as { schemaVersion: number }).schemaVersion).toBe(1);
    expect((data.settings as { guitarSound: string }).guitarSound).toBe('clean');
  });

  it('does not touch the input', () => {
    const input = v0Data();
    const copy = structuredClone(input);
    migrate(input, clock);
    expect(input).toEqual(copy);
  });

  it('returns current data as it is', () => {
    const data = { schemaVersion: SCHEMA_VERSION, progress: { a: 1 } };
    expect(migrate(data, clock)).toEqual(data);
  });

  it.each([[2], [-1], [0.5], ['1']])('rejects schema version %j', (version) => {
    expect(() => migrate({ schemaVersion: version }, clock)).toThrow(/schema version/i);
  });

  it('keeps missing parts missing', () => {
    expect(migrate({ schemaVersion: 0 }, clock)).toEqual({ schemaVersion: 1 });
  });
});

describe('migrateStorage when a write fails partway', () => {
  it('keeps what did not move under its v0 key and finishes on the next run', async () => {
    seedV0();
    const setItem = storage.setItem.bind(storage);
    const spy = vi.spyOn(storage, 'setItem').mockImplementation((key, value) => {
      if (key === KEYS.attempts) throw new DOMException('full', 'QuotaExceededError');
      setItem(key, value);
    });
    await expect(migrateStorage(adapter, clock)).rejects.toThrow();
    // What moved is readable now; what didn't is still waiting under its v0 key.
    expect((await new ProgressRepo(adapter, clock).load()).xp.total).toBe(45);
    expect(storage.getItem('os:progress')).toBeNull();
    expect(storage.getItem('os:attempts')).not.toBeNull();

    spy.mockRestore();
    expect(await migrateStorage(adapter, clock)).toEqual({ from: 0, to: 1 });
    expect(await new AttemptLog(adapter).list()).toEqual(V0['os:attempts']);
    expect(allKeys()).toEqual(V1_KEYS);
  });

  it('drops a v0 part whose current key was written since: that one is newer', async () => {
    seedV0();
    const newer = { ...defaultSettings(), tuning: 'facgce', updatedAt: NOW };
    storage.setItem(KEYS.settings, JSON.stringify(newer));
    expect(await migrateStorage(adapter, clock)).toEqual({ from: 0, to: 1 });
    expect(JSON.parse(storage.getItem(KEYS.settings)!)).toEqual(newer);
    expect(storage.getItem('os:settings')).toBeNull();
    expect((await new ProgressRepo(adapter, clock).load()).xp.total).toBe(45);
  });
});
