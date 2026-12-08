import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalStorageAdapter, type StorageAdapter } from './adapter';
import { MemoryStorage } from './memoryStorage';
import { KEYS } from './repos';
import { defaultJam, defaultProgress, defaultSettings } from './schema';
import {
  configureStorage,
  hydrateStores,
  resetStores,
  useHydrationStore,
  useJamStore,
  useProgressStore,
  useSettingsStore,
} from './stores';

const NOW = '2026-12-06T12:00:00.000Z';
const clock = () => new Date(NOW);

let storage: MemoryStorage;

// Section 10: a clean storage and fresh stores for every test.
beforeEach(() => {
  storage = new MemoryStorage();
  configureStorage(new LocalStorageAdapter(storage), clock);
  resetStores();
});

const stored = (key: string): unknown => JSON.parse(storage.getItem(key) ?? 'null');

/** What a reload does: fresh stores, hydrated from the same storage. */
async function reload() {
  resetStores();
  await hydrateStores();
}

describe('before hydration', () => {
  it('holds the defaults and says it is not hydrated', () => {
    expect(useHydrationStore.getState().hydrated).toBe(false);
    expect(useSettingsStore.getState().settings).toEqual(defaultSettings());
    expect(useProgressStore.getState().progress).toEqual(defaultProgress());
  });
});

describe('hydrateStores', () => {
  it('loads what is stored', async () => {
    const settings = { ...defaultSettings(), tuning: 'facgce' as const, updatedAt: NOW };
    const progress = { ...defaultProgress(), dailyGoalXp: 50 as const, updatedAt: NOW };
    storage.setItem(KEYS.settings, JSON.stringify(settings));
    storage.setItem(KEYS.progress, JSON.stringify(progress));
    await hydrateStores();
    expect(useHydrationStore.getState().hydrated).toBe(true);
    expect(useSettingsStore.getState().settings).toEqual(settings);
    expect(useProgressStore.getState().progress).toEqual(progress);
  });

  it('migrates v0 data first', async () => {
    const v0: Record<string, unknown> = JSON.parse(
      readFileSync(new URL('./migrations/v0.fixture.json', import.meta.url), 'utf8'),
    );
    for (const [key, value] of Object.entries(v0)) storage.setItem(key, JSON.stringify(value));
    await hydrateStores();
    expect(useSettingsStore.getState().settings.tuning).toBe('dropD');
    expect(useProgressStore.getState().progress.xp.total).toBe(45);
    expect(storage.getItem('os:settings')).toBeNull();
  });

  it('still opens the app, with defaults, if storage cannot be read', async () => {
    const broken: StorageAdapter = {
      get: () => Promise.reject(new Error('SecurityError')),
      set: () => Promise.reject(new Error('SecurityError')),
      remove: () => Promise.reject(new Error('SecurityError')),
      keys: () => Promise.reject(new Error('SecurityError')),
    };
    configureStorage(broken, clock);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await hydrateStores();
    expect(useHydrationStore.getState().hydrated).toBe(true);
    expect(useSettingsStore.getState().settings).toEqual(defaultSettings());
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe('settings store', () => {
  it('update changes state at once, stamps it and writes it through', async () => {
    await hydrateStores();
    const done = useSettingsStore.getState().update({ tuning: 'dropD', volume: 0.4 });
    expect(useSettingsStore.getState().settings).toMatchObject({ tuning: 'dropD', volume: 0.4 });
    expect(await done).toBe(true);
    const expected = { ...defaultSettings(), tuning: 'dropD', volume: 0.4, updatedAt: NOW };
    expect(useSettingsStore.getState().settings).toEqual(expected);
    expect(stored(KEYS.settings)).toEqual(expected);
  });

  it('persists and rehydrates', async () => {
    await hydrateStores();
    await useSettingsStore.getState().update({ guitarSound: 'overdrive', sound: false });
    await useSettingsStore.getState().update({ labels: 'names' });
    await reload();
    expect(useSettingsStore.getState().settings).toEqual({
      ...defaultSettings(),
      guitarSound: 'overdrive',
      sound: false,
      labels: 'names',
      updatedAt: NOW,
    });
  });

  it('keeps the last of several quick updates', async () => {
    await hydrateStores();
    const { update } = useSettingsStore.getState();
    await Promise.all([update({ tuning: 'dropD' }), update({ tuning: 'facgce' })]);
    await reload();
    expect(useSettingsStore.getState().settings.tuning).toBe('facgce');
  });

  it('keeps the change in memory when storage is full, and reports it', async () => {
    await hydrateStores();
    vi.spyOn(storage, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect(await useSettingsStore.getState().update({ reduceMotion: true })).toBe(false);
    expect(useSettingsStore.getState().settings.reduceMotion).toBe(true);
  });
});

describe('progress store', () => {
  it('persists and rehydrates', async () => {
    await hydrateStores();
    expect(await useProgressStore.getState().update({ dailyGoalXp: 30 })).toBe(true);
    expect(stored(KEYS.progress)).toEqual({
      ...defaultProgress(),
      dailyGoalXp: 30,
      updatedAt: NOW,
    });
    await reload();
    expect(useProgressStore.getState().progress).toEqual({
      ...defaultProgress(),
      dailyGoalXp: 30,
      updatedAt: NOW,
    });
  });
});

describe('jam store', () => {
  it('persists and rehydrates', async () => {
    await hydrateStores();
    expect(await useJamStore.getState().update({ root: 'D', scale: 'phrygian' })).toBe(true);
    const expected = { ...defaultJam(), root: 'D', scale: 'phrygian', updatedAt: NOW };
    expect(stored(KEYS.jam)).toEqual(expected);
    await reload();
    expect(useJamStore.getState().jam).toEqual(expected);
    resetStores();
    expect(useJamStore.getState().jam).toEqual(defaultJam());
  });
});

describe('resetStores', () => {
  it('goes back to defaults without touching storage', async () => {
    await hydrateStores();
    await useSettingsStore.getState().update({ tuning: 'dropD' });
    resetStores();
    expect(useHydrationStore.getState().hydrated).toBe(false);
    expect(useSettingsStore.getState().settings).toEqual(defaultSettings());
    expect(stored(KEYS.settings)).toMatchObject({ tuning: 'dropD' });
  });
});

describe('hydrateStores after a failed migration', () => {
  it('still loads what the migration managed to move, not the defaults', async () => {
    const legacyProgress = { ...defaultProgress(), dailyGoalXp: 50 } as Record<string, unknown>;
    delete legacyProgress.schemaVersion;
    delete legacyProgress.updatedAt;
    storage.setItem('os:progress', JSON.stringify(legacyProgress));
    storage.setItem('os:attempts', '[]');
    const setItem = storage.setItem.bind(storage);
    vi.spyOn(storage, 'setItem').mockImplementation((key, value) => {
      if (key === KEYS.attempts) throw new DOMException('full', 'QuotaExceededError');
      setItem(key, value);
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await hydrateStores();
    expect(warn).toHaveBeenCalled();
    expect(useHydrationStore.getState().hydrated).toBe(true);
    expect(useProgressStore.getState().progress.dailyGoalXp).toBe(50);
    warn.mockRestore();
  });
});
