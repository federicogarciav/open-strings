// Persistence (docs/PLAN.md section 4). Only the repositories touch the adapter.
export { LocalStorageAdapter, NAMESPACE, StorageFullError, type StorageAdapter } from './adapter';
export { LEGACY_KEYS, MIGRATIONS, migrate, migrateStorage, type StoredData } from './migrations';
export {
  ATTEMPT_CAP,
  AttemptLog,
  KEYS,
  ProgressRepo,
  SettingsRepo,
  SrsRepo,
  type Clock,
  type NewAttempt,
  type SaveResult,
} from './repos';
export {
  BACKUP_APP,
  backupFileName,
  eraseAll,
  exportBackup,
  importBackup,
  type Backup,
  type ImportResult,
} from './backup';
export * from './schema';
export {
  configureStorage,
  currentStorage,
  hydrateStores,
  resetStores,
  useHydrationStore,
  useProgressStore,
  useSettingsStore,
  type ProgressState,
  type SettingsState,
} from './stores';
