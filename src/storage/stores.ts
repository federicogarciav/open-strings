import { create } from 'zustand';
import { LocalStorageAdapter, type StorageAdapter } from './adapter';
import { migrateStorage } from './migrations';
import { JamRepo, ProgressRepo, SettingsRepo, type Clock } from './repos';
import {
  defaultJam,
  defaultProgress,
  defaultSettings,
  type Jam,
  type Progress,
  type Settings,
} from './schema';

// Zustand stores for the persisted records (docs/PLAN.md F5.2). They hold the defaults until
// hydrateStores() has read storage; the app shell renders nothing before that. Every change is
// written through to the repository at once.

type Repos = {
  adapter: StorageAdapter;
  clock: Clock;
  settings: SettingsRepo;
  progress: ProgressRepo;
  jam: JamRepo;
};

const systemClock: Clock = () => new Date();

function makeRepos(adapter: StorageAdapter, clock: Clock): Repos {
  return {
    adapter,
    clock,
    settings: new SettingsRepo(adapter, clock),
    progress: new ProgressRepo(adapter, clock),
    jam: new JamRepo(adapter, clock),
  };
}

let repos = makeRepos(new LocalStorageAdapter(), systemClock);

/** Points the stores at another storage. Tests use it; the app keeps the localStorage default. */
export function configureStorage(adapter: StorageAdapter, clock: Clock = systemClock): void {
  repos = makeRepos(adapter, clock);
}

/** The adapter and clock the stores use, for the backup code. */
export const currentStorage = (): { adapter: StorageAdapter; clock: Clock } => ({
  adapter: repos.adapter,
  clock: repos.clock,
});

/** Fields a screen can change; updatedAt is the repository's job. */
type Patch<T> = Partial<Omit<T, 'updatedAt' | 'schemaVersion'>>;

type RecordState<K extends string, T> = Record<K, T> & {
  /** Applies the change now and writes it through. Resolves false if storage was full. */
  update(patch: Patch<T>): Promise<boolean>;
};

export type SettingsState = RecordState<'settings', Settings>;
export type ProgressState = RecordState<'progress', Progress>;
export type JamState = RecordState<'jam', Jam>;

export const useSettingsStore = create<SettingsState>()((set, get) => ({
  settings: defaultSettings(),
  update(patch) {
    const next = repos.settings.stamp({ ...get().settings, ...patch });
    set({ settings: next });
    return repos.settings.replace(next);
  },
}));

export const useProgressStore = create<ProgressState>()((set, get) => ({
  progress: defaultProgress(),
  update(patch) {
    const next = repos.progress.stamp({ ...get().progress, ...patch });
    set({ progress: next });
    return repos.progress.replace(next);
  },
}));

export const useJamStore = create<JamState>()((set, get) => ({
  jam: defaultJam(),
  update(patch) {
    const next = repos.jam.stamp({ ...get().jam, ...patch });
    set({ jam: next });
    return repos.jam.replace(next);
  },
}));

export const useHydrationStore = create<{ hydrated: boolean }>()(() => ({ hydrated: false }));

/** Runs pending migrations, then loads every store. Never rejects: on failure the defaults stay. */
export async function hydrateStores(): Promise<void> {
  try {
    await migrateStorage(repos.adapter, repos.clock);
  } catch (error) {
    // What did move is under the current keys and loads below; the rest tries again next launch.
    console.warn('Could not finish moving saved data to the new format.', error);
  }
  try {
    const [settings, progress, jam] = await Promise.all([
      repos.settings.load(),
      repos.progress.load(),
      repos.jam.load(),
    ]);
    useSettingsStore.setState({ settings });
    useProgressStore.setState({ progress });
    useJamStore.setState({ jam });
  } catch (error) {
    // Storage blocked (a locked-down browser): the app still works, it just won't remember.
    console.warn('Could not read saved data; starting from defaults.', error);
  }
  useHydrationStore.setState({ hydrated: true });
}

/** Back to the defaults and not hydrated, without touching storage. For tests and after an import. */
export function resetStores(): void {
  useSettingsStore.setState({ settings: defaultSettings() });
  useProgressStore.setState({ progress: defaultProgress() });
  useJamStore.setState({ jam: defaultJam() });
  useHydrationStore.setState({ hydrated: false });
}
