import { beforeEach, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import {
  KEYS,
  LocalStorageAdapter,
  configureStorage,
  defaultSettings,
  resetStores,
  useSettingsStore,
  type StorageAdapter,
} from '../storage';
import { MemoryStorage } from '../storage/memoryStorage';
import { HydrationGate } from './HydrationGate';

let storage: MemoryStorage;

beforeEach(() => {
  storage = new MemoryStorage();
  configureStorage(new LocalStorageAdapter(storage));
  resetStores();
});

function Tuning() {
  return <p>Tuning: {useSettingsStore((s) => s.settings.tuning)}</p>;
}

it('shows nothing until storage is read, then the app with the saved settings', async () => {
  storage.setItem(KEYS.settings, JSON.stringify({ ...defaultSettings(), tuning: 'facgce' }));
  // Holds every read until the test lets it go.
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  const real = new LocalStorageAdapter(storage);
  const slow: StorageAdapter = {
    get: async (key) => (await held, real.get(key)),
    set: (key, value) => real.set(key, value),
    remove: (key) => real.remove(key),
    keys: async (prefix) => (await held, real.keys(prefix)),
  };
  configureStorage(slow);

  const screen = await render(
    <HydrationGate>
      <Tuning />
    </HydrationGate>,
  );
  expect(screen.container.textContent).toBe('');
  release();
  // Never the defaults first: the first thing shown is the saved tuning.
  await expect.element(screen.getByText('Tuning: facgce')).toBeVisible();
});
