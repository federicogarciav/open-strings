import type { z } from 'zod';
import { StorageFullError, type StorageAdapter } from './adapter';
import {
  attemptSchema,
  defaultJam,
  defaultProgress,
  defaultSettings,
  jamSchema,
  progressSchema,
  settingsSchema,
  srsItemSchema,
  type Attempt,
  type Jam,
  type Progress,
  type Settings,
  type SrsItem,
} from './schema';

// The repositories are the only code that talks to the StorageAdapter (docs/PLAN.md section 4).
// Every record carries updatedAt and attempts are append-only with UUIDs, so a later sync can
// union the attempts and let the newest record win.

export const KEYS = {
  progress: 'os:v1:progress',
  settings: 'os:v1:settings',
  srs: 'os:v1:srs',
  attempts: 'os:v1:attempts',
  jam: 'os:v1:jam',
} as const;

/** The log keeps the newest attempts only, so localStorage never fills up with them. */
export const ATTEMPT_CAP = 5000;

export type Clock = () => Date;
const systemClock: Clock = () => new Date();

/** What a save did: the value as stamped, and whether it reached storage. */
export type SaveResult<T> = { value: T; saved: boolean };

/** Writes `value`; false if storage is full. Other errors are real bugs and propagate. */
async function write(adapter: StorageAdapter, key: string, value: unknown): Promise<boolean> {
  try {
    await adapter.set(key, value);
    return true;
  } catch (error) {
    if (error instanceof StorageFullError) return false;
    throw error;
  }
}

// Read-modify-write calls (an upsert, an append) run one at a time per adapter, even from different
// repository objects; otherwise two overlapping appends would both read the old list and one would
// be lost.
const queues = new WeakMap<StorageAdapter, Promise<unknown>>();
function serially<T>(adapter: StorageAdapter, task: () => Promise<T>): Promise<T> {
  const previous = queues.get(adapter) ?? Promise.resolve();
  const next = previous.then(task, task);
  queues.set(
    adapter,
    next.catch(() => {}),
  );
  return next;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** One record under one key, with defaults for missing, corrupt or invalid data. */
class RecordRepo<T extends { updatedAt: string }> {
  constructor(
    protected readonly adapter: StorageAdapter,
    private readonly key: string,
    private readonly schema: z.ZodType<T>,
    private readonly defaults: () => T,
    private readonly clock: Clock,
  ) {}

  async load(): Promise<T> {
    const raw = await this.adapter.get<unknown>(this.key);
    if (!isObject(raw)) return this.defaults();
    // A field added since the record was saved takes its default; the rest must all be valid.
    const parsed = this.schema.safeParse({ ...this.defaults(), ...raw });
    return parsed.success ? parsed.data : this.defaults();
  }

  /** The value with updatedAt set to now. */
  stamp(value: T): T {
    return { ...value, updatedAt: this.clock().toISOString() };
  }

  /** Stamps and writes. Never throws on a full storage: `saved` is false instead. */
  async save(value: T): Promise<SaveResult<T>> {
    const stamped = this.stamp(value);
    return { value: stamped, saved: await this.replace(stamped) };
  }

  /** Writes the value exactly as given (an import, or a value already stamped). */
  replace(value: T): Promise<boolean> {
    return write(this.adapter, this.key, value);
  }
}

export class SettingsRepo extends RecordRepo<Settings> {
  constructor(adapter: StorageAdapter, clock: Clock = systemClock) {
    super(adapter, KEYS.settings, settingsSchema, defaultSettings, clock);
  }
}

export class ProgressRepo extends RecordRepo<Progress> {
  constructor(adapter: StorageAdapter, clock: Clock = systemClock) {
    super(adapter, KEYS.progress, progressSchema, defaultProgress, clock);
  }
}

export class JamRepo extends RecordRepo<Jam> {
  constructor(adapter: StorageAdapter, clock: Clock = systemClock) {
    super(adapter, KEYS.jam, jamSchema, defaultJam, clock);
  }
}

/** Reads a stored list, keeping the entries that pass the schema. */
async function loadList<T>(adapter: StorageAdapter, key: string, schema: z.ZodType<T>) {
  const raw = await adapter.get<unknown>(key);
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry) => {
    const parsed = schema.safeParse(entry);
    return parsed.success ? [parsed.data] : [];
  });
}

export class SrsRepo {
  constructor(
    private readonly adapter: StorageAdapter,
    private readonly clock: Clock = systemClock,
  ) {}

  load(): Promise<SrsItem[]> {
    return loadList(this.adapter, KEYS.srs, srsItemSchema);
  }

  /** Adds the items, or replaces the ones with the same id, stamping each with now. */
  upsert(items: SrsItem[]): Promise<SaveResult<SrsItem[]>> {
    return serially(this.adapter, async () => {
      const updatedAt = this.clock().toISOString();
      const byId = new Map((await this.load()).map((item) => [item.id, item]));
      const stamped = items.map((item) => ({ ...item, updatedAt }));
      for (const item of stamped) byId.set(item.id, item);
      return { value: stamped, saved: await write(this.adapter, KEYS.srs, [...byId.values()]) };
    });
  }

  /** Writes the list exactly as given (an import). */
  replace(items: SrsItem[]): Promise<boolean> {
    return serially(this.adapter, () => write(this.adapter, KEYS.srs, items));
  }
}

export type NewAttempt = Omit<Attempt, 'id'>;

export class AttemptLog {
  private readonly newId: () => string;

  constructor(
    private readonly adapter: StorageAdapter,
    { newId = () => crypto.randomUUID() }: { newId?: () => string } = {},
  ) {
    this.newId = newId;
  }

  /** Oldest first. */
  list(): Promise<Attempt[]> {
    return loadList(this.adapter, KEYS.attempts, attemptSchema);
  }

  append(attempt: NewAttempt): Promise<SaveResult<Attempt>> {
    return serially(this.adapter, async () => {
      const value: Attempt = { id: this.newId(), ...attempt };
      const saved = await this.store([...(await this.list()), value]);
      return { value, saved };
    });
  }

  /** Writes the list as given, capped (an import). */
  replace(attempts: Attempt[]): Promise<boolean> {
    return serially(this.adapter, () => this.store(attempts));
  }

  /** Keeps the newest ATTEMPT_CAP; if storage is full, the newest half of those, once. */
  private async store(attempts: Attempt[]): Promise<boolean> {
    const capped = attempts.slice(-ATTEMPT_CAP);
    if (await write(this.adapter, KEYS.attempts, capped)) return true;
    return write(this.adapter, KEYS.attempts, capped.slice(-Math.floor(capped.length / 2)));
  }
}
