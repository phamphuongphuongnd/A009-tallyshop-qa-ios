import type { EngineModel } from './model';

/**
 * A bounded memo kept in `model.memo` (freed with the model): `get(key)` refreshes, `set` drops the oldest beyond `max`.
 * The engine's per-range / per-period results are worth keeping (the same ones are asked for on every screen) but a
 * session that visits many custom ranges must not grow without limit (A13 PSS).
 */
export interface BoundedMemo<V> {
  get(key: string): V | undefined;
  set(key: string, value: V): void;
}

export function boundedMemo<V>(model: EngineModel, name: string, max: number): BoundedMemo<V> {
  const slot = `lru|${name}`;
  let map = model.memo.get(slot) as Map<string, V> | undefined;
  if (!map) {
    map = new Map<string, V>();
    model.memo.set(slot, map);
  }
  const m = map;
  return {
    get(key) {
      const v = m.get(key);
      if (v !== undefined) {
        m.delete(key);
        m.set(key, v);
      }
      return v;
    },
    set(key, value) {
      m.delete(key);
      m.set(key, value);
      while (m.size > max) m.delete(m.keys().next().value as string);
    },
  };
}
