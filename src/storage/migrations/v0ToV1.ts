import type { Migration } from './types';

/**
 * v0 is the shape before versioning: unversioned keys (`os:progress`...), no `schemaVersion`, no
 * `updatedAt`, and settings without `guitarSound`. v1 adds them. See v0.fixture.json.
 */
export const v0ToV1: Migration = {
  from: 0,
  to: 1,
  up(data, now) {
    const next = { ...data };
    if (isObject(data.progress))
      next.progress = { ...data.progress, schemaVersion: 1, updatedAt: now };
    if (isObject(data.settings))
      next.settings = { guitarSound: 'clean', ...data.settings, updatedAt: now };
    // An SRS item was last changed when it was last answered.
    if (Array.isArray(data.srs))
      next.srs = data.srs.map((item: unknown) =>
        isObject(item) ? { ...item, updatedAt: item.lastAt } : item,
      );
    return next;
  },
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
