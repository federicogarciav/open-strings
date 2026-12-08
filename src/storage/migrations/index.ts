import type { StorageAdapter } from '../adapter';
import { KEYS, type Clock } from '../repos';
import { SCHEMA_VERSION } from '../schema';
import type { Migration, StoredData } from './types';
import { v0ToV1 } from './v0ToV1';

export type { Migration, StoredData } from './types';

/** In order, one version at a time, ending at SCHEMA_VERSION. */
export const MIGRATIONS: readonly Migration[] = [v0ToV1];

/** Where a v0 build kept its data, before keys carried a version. */
export const LEGACY_KEYS = {
  progress: 'os:progress',
  settings: 'os:settings',
  srs: 'os:srs',
  attempts: 'os:attempts',
} as const;

// The parts a v0 build had: records added since (jam) have nothing to move.
type Part = keyof typeof LEGACY_KEYS;
const PARTS = Object.keys(LEGACY_KEYS) as Part[];

/**
 * Brings data from any earlier schema version up to the current one. Throws on a version it
 * doesn't know, such as one from a newer app.
 */
export function migrate(
  data: { schemaVersion: unknown } & Omit<StoredData, 'schemaVersion'>,
  clock: Clock,
): StoredData {
  const version = data.schemaVersion;
  if (
    typeof version !== 'number' ||
    !Number.isInteger(version) ||
    version < 0 ||
    version > SCHEMA_VERSION
  ) {
    throw new RangeError(`Unknown schema version ${JSON.stringify(version)}`);
  }
  const now = clock().toISOString();
  let current: StoredData = { ...data, schemaVersion: version };
  for (const step of MIGRATIONS) {
    if (step.from === current.schemaVersion)
      current = { ...step.up(current, now), schemaVersion: step.to };
  }
  return current;
}

/**
 * Runs at startup, before anything reads storage. Moves v0 data to the current keys and removes the
 * old ones, one part at a time: if a write fails, the parts not yet moved stay under their v0 keys
 * and move on the next run. Returns the versions it migrated between, or null when there was
 * nothing to do.
 */
export async function migrateStorage(
  adapter: StorageAdapter,
  clock: Clock,
): Promise<{ from: number; to: number } | null> {
  const keys = await adapter.keys();
  const found = PARTS.filter((part) => keys.includes(LEGACY_KEYS[part]));
  if (found.length === 0) return null;

  const data: StoredData = { schemaVersion: 0 };
  for (const part of found) {
    // A corrupt part reads as null and is dropped; the repositories default it.
    const value = await adapter.get<unknown>(LEGACY_KEYS[part]);
    if (value !== null) data[part] = value;
  }
  const migrated = migrate(data, clock);
  for (const part of found) {
    // Data already under the current key was written since, so it is newer: keep it.
    if (migrated[part] !== undefined && !keys.includes(KEYS[part])) {
      await adapter.set(KEYS[part], migrated[part]);
    }
    // Only once the new key is written, so a failed write leaves this part to migrate next time.
    await adapter.remove(LEGACY_KEYS[part]);
  }
  return { from: 0, to: migrated.schemaVersion };
}
