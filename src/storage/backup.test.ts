import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalStorageAdapter } from './adapter';
import { BACKUP_APP, backupFileName, eraseAll, exportBackup, importBackup } from './backup';
import { MemoryStorage } from './memoryStorage';
import { AttemptLog, KEYS, ProgressRepo, SettingsRepo, SrsRepo } from './repos';
import { SCHEMA_VERSION, defaultProgress, defaultSettings, type SrsItem } from './schema';

const NOW = '2026-12-06T12:00:00.000Z';
const clock = () => new Date(NOW);

const fresh = () => {
  const storage = new MemoryStorage();
  return { storage, adapter: new LocalStorageAdapter(storage) };
};

const srsItem: SrsItem = {
  id: 'interval:M3',
  kind: 'interval',
  box: 3,
  due: '2026-12-13T00:00:00.000Z',
  seen: 4,
  correct: 3,
  lastAt: '2026-12-06T10:00:00.000Z',
  updatedAt: '2026-12-06T10:00:00.000Z',
};

/** Storage with something in every record. */
async function seeded() {
  const s = fresh();
  await new SettingsRepo(s.adapter, clock).save({
    ...defaultSettings(),
    tuning: 'facgce',
    guitarSound: 'overdrive',
    volume: 0.35,
  });
  await new ProgressRepo(s.adapter, clock).save({
    ...defaultProgress(),
    completedLessons: { 'u1-l1': { firstAt: NOW, bestAccuracy: 0.75, timesDone: 2 } },
    xp: { total: 30, byDay: { '2026-12-06': 30 } },
    dailyGoalXp: 30,
  });
  await new SrsRepo(s.adapter, clock).replace([srsItem]);
  await new AttemptLog(s.adapter, { newId: () => 'a1b2c3d4-0000-4000-8000-000000000001' }).append({
    at: NOW,
    questionType: 'nameInterval',
    srsItemId: 'interval:M3',
    correct: true,
    ms: 1800,
    source: 'practice',
  });
  return s;
}

let source: Awaited<ReturnType<typeof seeded>>;
let target: ReturnType<typeof fresh>;

beforeEach(async () => {
  source = await seeded();
  target = fresh();
});

describe('exportBackup', () => {
  it('holds every record, the schema version and when it was made', async () => {
    const backup = await exportBackup(source.adapter, clock);
    expect(backup).toEqual({
      app: BACKUP_APP,
      schemaVersion: SCHEMA_VERSION,
      exportedAt: NOW,
      settings: await new SettingsRepo(source.adapter).load(),
      progress: await new ProgressRepo(source.adapter).load(),
      srs: [srsItem],
      attempts: await new AttemptLog(source.adapter).list(),
    });
    expect(backup.settings.tuning).toBe('facgce');
    expect(backup.attempts).toHaveLength(1);
  });

  it('names the file after the local day', () => {
    expect(backupFileName(new Date(2026, 11, 6, 23, 30))).toBe(
      'open-strings-backup-2026-12-06.json',
    );
    expect(backupFileName(new Date(2027, 0, 9, 0, 5))).toBe('open-strings-backup-2027-01-09.json');
  });
});

describe('export then import', () => {
  it('round-trips exactly', async () => {
    const text = JSON.stringify(await exportBackup(source.adapter, clock));
    expect(await importBackup(target.adapter, text, clock)).toEqual({ ok: true });
    expect(JSON.stringify(await exportBackup(target.adapter, clock))).toBe(text);
    // And the stored bytes match too: nothing was restamped on the way in.
    for (const key of Object.values(KEYS)) {
      expect(target.storage.getItem(key)).toBe(source.storage.getItem(key));
    }
  });

  it('replaces what was there, including records the backup does not change', async () => {
    await new SettingsRepo(target.adapter, clock).save({ ...defaultSettings(), tuning: 'dropD' });
    const text = JSON.stringify(await exportBackup(source.adapter, clock));
    await importBackup(target.adapter, text, clock);
    expect((await new SettingsRepo(target.adapter).load()).tuning).toBe('facgce');
  });

  it('migrates a backup from an older schema version', async () => {
    const v0: Record<string, unknown> = JSON.parse(
      readFileSync(new URL('./migrations/v0.fixture.json', import.meta.url), 'utf8'),
    );
    const old = {
      app: BACKUP_APP,
      schemaVersion: 0,
      exportedAt: '2026-11-21T19:00:00.000Z',
      settings: v0['os:settings'],
      progress: v0['os:progress'],
      srs: v0['os:srs'],
      attempts: v0['os:attempts'],
    };
    expect(await importBackup(target.adapter, JSON.stringify(old), clock)).toEqual({ ok: true });
    const settings = await new SettingsRepo(target.adapter).load();
    expect(settings).toMatchObject({ tuning: 'dropD', guitarSound: 'clean', updatedAt: NOW });
    expect((await new ProgressRepo(target.adapter).load()).xp.total).toBe(45);
  });
});

describe('importBackup rejects a bad file with a message, and changes nothing', () => {
  const valid = async () => exportBackup(source.adapter, clock);

  it.each([
    ['text that is not JSON', async () => 'hello', /not a backup file|valid JSON/i],
    ['an empty file', async () => '', /not a backup file|valid JSON/i],
    ['JSON that is not an object', async () => '[1, 2]', /not an Open Strings backup/i],
    [
      'another app’s file',
      async () => JSON.stringify({ ...(await valid()), app: 'other' }),
      /not an Open Strings backup/i,
    ],
    [
      'a backup from a newer version',
      async () => JSON.stringify({ ...(await valid()), schemaVersion: SCHEMA_VERSION + 1 }),
      /newer version/i,
    ],
    [
      'a broken settings record',
      async () => {
        const b = await valid();
        return JSON.stringify({ ...b, settings: { ...b.settings, tuning: 'banjo' } });
      },
      /settings\.tuning/,
    ],
    [
      'a broken attempt',
      async () => {
        const b = await valid();
        return JSON.stringify({ ...b, attempts: [{ ...b.attempts[0], ms: 'fast' }] });
      },
      /attempts\.0\.ms/,
    ],
    [
      'a missing record',
      async () => {
        const b: Partial<Awaited<ReturnType<typeof valid>>> = await valid();
        delete b.progress;
        return JSON.stringify(b);
      },
      /progress/,
    ],
  ])('%s', async (_, makeText, message) => {
    await new SettingsRepo(target.adapter, clock).save({ ...defaultSettings(), tuning: 'dropD' });
    const before = JSON.stringify(Object.values(KEYS).map((k) => target.storage.getItem(k)));
    const result = await importBackup(target.adapter, await makeText(), clock);
    expect(result.ok).toBe(false);
    expect(result.ok ? '' : result.message).toMatch(message);
    expect(JSON.stringify(Object.values(KEYS).map((k) => target.storage.getItem(k)))).toBe(before);
  });

  it('says so when storage is full', async () => {
    const text = JSON.stringify(await valid());
    vi.spyOn(target.storage, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    const result = await importBackup(target.adapter, text, clock);
    expect(result).toEqual({ ok: false, message: expect.stringMatching(/storage is full/i) });
  });
});

describe('eraseAll', () => {
  it('removes everything the app stored and nothing else', async () => {
    source.storage.setItem('os:settings', '{}');
    source.storage.setItem('another-app', 'keep');
    await eraseAll(source.adapter);
    expect(source.storage.length).toBe(1);
    expect(source.storage.getItem('another-app')).toBe('keep');
  });
});

describe('importBackup when a write fails partway', () => {
  it('puts back what was there before, so nothing is half imported', async () => {
    await new SettingsRepo(target.adapter, clock).save({ ...defaultSettings(), tuning: 'dropD' });
    await new ProgressRepo(target.adapter, clock).save({ ...defaultProgress(), dailyGoalXp: 10 });
    const before = Object.values(KEYS).map((k) => target.storage.getItem(k));
    const text = JSON.stringify(await exportBackup(source.adapter, clock));
    const setItem = target.storage.setItem.bind(target.storage);
    vi.spyOn(target.storage, 'setItem').mockImplementation((key, value) => {
      if (key === KEYS.attempts) throw new DOMException('full', 'QuotaExceededError');
      setItem(key, value);
    });
    const result = await importBackup(target.adapter, text, clock);
    expect(result).toEqual({ ok: false, message: expect.stringMatching(/storage is full/i) });
    expect(Object.values(KEYS).map((k) => target.storage.getItem(k))).toEqual(before);
  });
});
