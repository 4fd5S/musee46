/**
 * Shared resource registry with reference counting (OUBLI).
 * A resource used by several worlds (a particle sprite, a common geometry) is
 * created once, counted on every acquire, and disposed only when the last
 * owner releases it. disposeObject() releases instead of disposing any
 * resource tagged with userData.sharedKey.
 */
const registry = new Map(); // key → { res, count }

export function acquire(key, factory) {
  let e = registry.get(key);
  if (!e) {
    const res = factory();
    res.userData = { ...(res.userData || {}), sharedKey: key };
    e = { res, count: 0 };
    registry.set(key, e);
  }
  e.count++;
  return e.res;
}

export function release(key) {
  const e = registry.get(key);
  if (!e) return;
  e.count--;
  if (e.count <= 0) { e.res.dispose?.(); registry.delete(key); }
}

export const sharedStats = () => [...registry.entries()].map(([k, e]) => ({ key: k, count: e.count }));
