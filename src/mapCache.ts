import type { TrackLayout } from './types.js';

// Only module-level caches register here. Keys remain weak, including imported maps.
const caches: WeakMap<TrackLayout, unknown>[] = [];

export function createMapCache<T>(): WeakMap<TrackLayout, T> {
  const cache = new WeakMap<TrackLayout, T>();
  caches.push(cache);
  return cache;
}

/** Call after editing a map in place, before compiling or querying it again. */
export function invalidateMapCaches(map: TrackLayout): void {
  for (const cache of caches) cache.delete(map);
}
