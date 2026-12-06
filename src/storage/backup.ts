import { z } from 'zod';
import type { StorageAdapter } from './adapter';
import { migrate } from './migrations';
import { AttemptLog, KEYS, ProgressRepo, SettingsRepo, SrsRepo, type Clock } from './repos';
import {
  SCHEMA_VERSION,
  attemptSchema,
  progressSchema,
  settingsSchema,
  srsItemSchema,
} from './schema';

// Manual backup (docs/PLAN.md section 4 and F5.3): everything the app stores, as one JSON file.

export const BACKUP_APP = 'open-strings';

const backupSchema = z.object({
  app: z.literal(BACKUP_APP),
  schemaVersion: z.literal(SCHEMA_VERSION),
  exportedAt: z.string(),
  settings: settingsSchema,
  progress: progressSchema,
  srs: z.array(srsItemSchema),
  attempts: z.array(attemptSchema),
});
export type Backup = z.infer<typeof backupSchema>;

export type ImportResult = { ok: true } | { ok: false; message: string };

export async function exportBackup(adapter: StorageAdapter, clock: Clock): Promise<Backup> {
  return {
    app: BACKUP_APP,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: clock().toISOString(),
    settings: await new SettingsRepo(adapter).load(),
    progress: await new ProgressRepo(adapter).load(),
    srs: await new SrsRepo(adapter).load(),
    attempts: await new AttemptLog(adapter).list(),
  };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** open-strings-backup-YYYY-MM-DD.json, by the local calendar day. */
export const backupFileName = (date: Date): string =>
  `open-strings-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Reads and checks a backup file. Older versions are migrated first. */
function parseBackup(
  text: string,
  clock: Clock,
): { ok: true; backup: Backup } | { ok: false; message: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, message: 'This is not a backup file: it is not valid JSON.' };
  }
  if (!isObject(raw) || raw.app !== BACKUP_APP) {
    return { ok: false, message: 'This is not an Open Strings backup.' };
  }
  const version = raw.schemaVersion;
  if (typeof version === 'number' && version > SCHEMA_VERSION) {
    return {
      ok: false,
      message: 'This backup is from a newer version of the app. Update the app, then try again.',
    };
  }
  let data: unknown;
  try {
    data = { ...raw, ...migrate({ ...raw, schemaVersion: version }, clock) };
  } catch {
    return { ok: false, message: 'This backup has an unknown version.' };
  }
  const parsed = backupSchema.safeParse(data);
  if (!parsed.success) {
    const where = parsed.error.issues[0]?.path.join('.') || 'the file';
    return {
      ok: false,
      message: `This backup is damaged (problem at ${where}). Nothing was changed.`,
    };
  }
  return { ok: true, backup: parsed.data };
}

/**
 * Replaces everything stored with the backup's contents, exactly as they are in the file. A file
 * that doesn't pass the checks, or doesn't fit in storage, changes nothing.
 */
export async function importBackup(
  adapter: StorageAdapter,
  text: string,
  clock: Clock,
): Promise<ImportResult> {
  const result = parseBackup(text, clock);
  if (!result.ok) return result;
  const { settings, progress, srs, attempts } = result.backup;
  // What is stored now, to put back if a write fails: never leave half a backup in place.
  const before = new Map<string, unknown>();
  for (const key of Object.values(KEYS)) before.set(key, await adapter.get<unknown>(key));
  const saved =
    (await new SettingsRepo(adapter).replace(settings)) &&
    (await new ProgressRepo(adapter).replace(progress)) &&
    (await new SrsRepo(adapter).replace(srs)) &&
    (await new AttemptLog(adapter).replace(attempts));
  if (!saved) {
    for (const [key, value] of before) {
      if (value === null) await adapter.remove(key);
      else await adapter.set(key, value);
    }
    return {
      ok: false,
      message: 'The storage is full, so the backup was not restored. Nothing was changed.',
    };
  }
  return { ok: true };
}

/** Removes everything the app has stored (the confirmed reset). Other sites' data is untouched. */
export async function eraseAll(adapter: StorageAdapter): Promise<void> {
  for (const key of await adapter.keys()) await adapter.remove(key);
}
