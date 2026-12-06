/**
 * Everything the app stores, as one object: what migrations work on and what a backup file holds.
 * Each part is whatever was stored (unknown until the schemas check it); missing parts stay missing.
 */
export type StoredData = {
  schemaVersion: number;
  progress?: unknown;
  settings?: unknown;
  srs?: unknown;
  attempts?: unknown;
};

/** One step from schema version `from` to `from + 1`. Returns new data; never edits its input. */
export type Migration = {
  from: number;
  to: number;
  /** `now` is an ISO timestamp, for records that gain an updatedAt. */
  up(data: StoredData, now: string): StoredData;
};
