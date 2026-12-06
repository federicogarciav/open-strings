import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalStorageAdapter, NAMESPACE, StorageFullError } from './adapter';
import { MemoryStorage } from './memoryStorage';

let storage: MemoryStorage;
let adapter: LocalStorageAdapter;

beforeEach(() => {
  storage = new MemoryStorage();
  adapter = new LocalStorageAdapter(storage);
});

const quotaError = () => new DOMException('The quota has been exceeded.', 'QuotaExceededError');

describe('LocalStorageAdapter', () => {
  it('returns null for a key that was never set', async () => {
    expect(await adapter.get('os:v1:settings')).toBeNull();
  });

  it('stores values as JSON and reads them back', async () => {
    const value = { a: 1, b: ['x', null], c: { d: true } };
    await adapter.set('os:v1:thing', value);
    expect(storage.getItem('os:v1:thing')).toBe(JSON.stringify(value));
    expect(await adapter.get('os:v1:thing')).toEqual(value);
  });

  it('reads corrupt JSON as null instead of throwing', async () => {
    storage.setItem('os:v1:progress', '{"xp": 4');
    expect(await adapter.get('os:v1:progress')).toBeNull();
  });

  it('removes a key', async () => {
    await adapter.set('os:v1:a', 1);
    await adapter.remove('os:v1:a');
    expect(storage.getItem('os:v1:a')).toBeNull();
  });

  it('lists only keys in its namespace, filtered by prefix', async () => {
    storage.setItem('other-app', '1');
    storage.setItem('os:v1:progress', '{}');
    storage.setItem('os:v1:settings', '{}');
    storage.setItem('os:settings', '{}');
    expect(NAMESPACE).toBe('os:');
    expect((await adapter.keys()).sort()).toEqual([
      'os:settings',
      'os:v1:progress',
      'os:v1:settings',
    ]);
    expect((await adapter.keys('os:v1:')).sort()).toEqual(['os:v1:progress', 'os:v1:settings']);
    // A prefix outside the namespace finds nothing, even when such keys exist.
    expect(await adapter.keys('other')).toEqual([]);
  });

  it('turns a quota error into StorageFullError and keeps the old value', async () => {
    await adapter.set('os:v1:a', 'old');
    vi.spyOn(storage, 'setItem').mockImplementation(() => {
      throw quotaError();
    });
    await expect(adapter.set('os:v1:a', 'new')).rejects.toBeInstanceOf(StorageFullError);
    expect(await adapter.get('os:v1:a')).toBe('old');
  });

  it('recognises the legacy quota error code too', async () => {
    vi.spyOn(storage, 'setItem').mockImplementation(() => {
      throw Object.assign(new Error('full'), { name: 'NS_ERROR_DOM_QUOTA_REACHED' });
    });
    await expect(adapter.set('os:v1:a', 1)).rejects.toBeInstanceOf(StorageFullError);
  });

  it('passes any other storage error through unchanged', async () => {
    const error = new DOMException('Blocked', 'SecurityError');
    vi.spyOn(storage, 'setItem').mockImplementation(() => {
      throw error;
    });
    await expect(adapter.set('os:v1:a', 1)).rejects.toBe(error);
  });
});
