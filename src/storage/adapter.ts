/**
 * Docs/PLAN.md section 4. Async even though localStorage is sync, so a network or IndexedDB adapter
 * can replace it later with no change above the repositories.
 */
export interface StorageAdapter {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T): Promise<void>;
  remove(key: string): Promise<void>;
  keys(prefix?: string): Promise<string[]>;
}

/** Every key the app writes starts with this, so it never reads or lists another app's data. */
export const NAMESPACE = 'os:';

/** The browser refused a write because its storage quota is used up. */
export class StorageFullError extends Error {
  constructor(options?: ErrorOptions) {
    super('Storage is full', options);
    this.name = 'StorageFullError';
  }
}

// QuotaExceededError everywhere today; Firefox used to name it NS_ERROR_DOM_QUOTA_REACHED.
const isQuotaError = (error: unknown): boolean =>
  error instanceof Error &&
  (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED');

/** The one place in the app that touches localStorage. Values are stored as JSON. */
export class LocalStorageAdapter implements StorageAdapter {
  /** Defaults to the page's localStorage, looked up on use, not on import. */
  constructor(private readonly storage?: Storage) {}

  private get store(): Storage {
    return this.storage ?? globalThis.localStorage;
  }

  async get<T>(key: string): Promise<T | null> {
    const raw = this.store.getItem(key);
    if (raw === null) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      // Corrupt data reads as missing; the repositories then fall back to their defaults.
      return null;
    }
  }

  async set<T>(key: string, value: T): Promise<void> {
    try {
      this.store.setItem(key, JSON.stringify(value));
    } catch (error) {
      if (isQuotaError(error)) throw new StorageFullError({ cause: error });
      throw error;
    }
  }

  async remove(key: string): Promise<void> {
    this.store.removeItem(key);
  }

  async keys(prefix: string = NAMESPACE): Promise<string[]> {
    const store = this.store;
    const found: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (key !== null && key.startsWith(NAMESPACE) && key.startsWith(prefix)) found.push(key);
    }
    return found;
  }
}
