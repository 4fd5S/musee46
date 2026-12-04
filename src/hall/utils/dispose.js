import { release } from '../oubli/shared.js';

/**
 * Frees GPU memory for everything under `root` (geometries, materials,
 * textures). Resources flagged as shared (userData.sharedKey) are not
 * destroyed: their reference count is decremented instead, so a resource still
 * used by another room survives.
 * Returns counts of what was actually disposed.
 */
export function disposeObject(root) {
  const stats = { geometries: 0, materials: 0, textures: 0, shared: 0 };
  if (!root) return stats;
  const geos = new Set(), mats = new Set(), texs = new Set();
  root.traverse((obj) => {
    if (obj.geometry) geos.add(obj.geometry);
    const list = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
    for (const m of list) mats.add(m);
  });
  const sharedTexRefs = []; // a shared texture is acquired once per material that uses it
  for (const m of mats) {
    const seen = new Set();
    for (const v of Object.values(m)) if (v && v.isTexture) seen.add(v);
    if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u?.value?.isTexture) seen.add(u.value);
    for (const t of seen) (t.userData?.sharedKey ? sharedTexRefs.push(t) : texs.add(t));
  }
  const free = (res, kind) => {
    const key = res.userData?.sharedKey;
    if (key) { release(key); stats.shared++; return; }
    res.dispose(); stats[kind]++;
  };
  geos.forEach((g) => free(g, 'geometries'));
  mats.forEach((m) => free(m, 'materials'));
  texs.forEach((t) => free(t, 'textures'));
  sharedTexRefs.forEach((t) => free(t, 'textures'));
  root.removeFromParent();
  return stats;
}
