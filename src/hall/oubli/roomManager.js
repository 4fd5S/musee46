import * as THREE from 'three';
import { dotTexture } from '../effects/particles.js';
import { tween, ease } from '../utils/tween.js';
import { disposeObject } from '../utils/dispose.js';

/**
 * OUBLI — "Every room leaves a memory. Every journey requires letting something go."
 *
 * Owns the lifecycle of the single active world (intro, hall, a room, Pingu's game):
 *   UNLOADED → LOADING → ACTIVE → LEAVING → DISPOSING → UNLOADED
 * LEAVING plays the dissolve (the room breaks into drifting light); DISPOSING
 * frees GPU resources, listeners, timers, tweens, DOM and audio of the world.
 * Only the active world is ever held in memory. Source JSON is never touched:
 * after a refresh everything comes back from the files.
 */
export const STATE = { UNLOADED: 'UNLOADED', LOADING: 'LOADING', ACTIVE: 'ACTIVE', LEAVING: 'LEAVING', DISPOSING: 'DISPOSING' };

export class RoomManager {
  constructor(engine) {
    this.engine = engine;
    this.state = STATE.UNLOADED;
    this.world = null;
    this.history = []; // last releases, for the OUBLI log and the test report
    this.listeners = new Set();
  }

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  _set(state, extra = {}) { this.state = state; for (const fn of this.listeners) fn({ state, world: this.world?.name, ...extra }); }

  /** LOADING → ACTIVE. `factory` may be async (dynamic import + data). */
  async load(factory, enterArgs) {
    this._set(STATE.LOADING);
    const world = await factory();
    this.world = world;
    this.engine.scene.add(world.root);
    world.enter?.(enterArgs);
    this.engine.world = world;
    return world;
  }

  activate() { this._set(STATE.ACTIVE); }

  /** LEAVING: the world dissolves into particles (skipped with reduced motion). */
  async leave({ animate = true, duration = 1.1 } = {}) {
    if (!this.world) return;
    this._set(STATE.LEAVING);
    this.world.onLeave?.();
    if (!animate) return;
    const pts = this._sample(this.world.root, 3500);
    if (!pts) return;
    const scene = this.engine.scene;
    scene.add(pts.points);
    const pos = pts.points.geometry.attributes.position;
    const base = pos.array.slice();
    const vel = pts.vel;
    this.world.root.visible = false;
    await tween({
      duration, easing: ease.inCubic,
      onUpdate: (k) => {
        for (let i = 0; i < pos.count; i++) {
          pos.array[i * 3] = base[i * 3] + vel[i * 3] * k * 3;
          pos.array[i * 3 + 1] = base[i * 3 + 1] + vel[i * 3 + 1] * k * 3 + k * k * 2.2;
          pos.array[i * 3 + 2] = base[i * 3 + 2] + vel[i * 3 + 2] * k * 3;
        }
        pos.needsUpdate = true;
        pts.points.material.opacity = 1 - k;
      },
    });
    disposeObject(pts.points);
  }

  /** DISPOSING → UNLOADED. Returns measured stats (renderer counters before/after). */
  dispose() {
    if (!this.world) return null;
    this._set(STATE.DISPOSING);
    const r = this.engine.renderer;
    const before = { ...r.info.memory };
    const heapBefore = performance.memory?.usedJSHeapSize;
    const name = this.world.name, label = this.world.label || name;
    const res = this.world.dispose() || {};
    this.world = null; this.engine.world = null;
    // force the renderer to forget programs that no longer have users
    r.renderLists.dispose();
    const after = { ...r.info.memory };
    const entry = {
      world: name, label, at: new Date().toLocaleTimeString('fr-FR'),
      geometriesFreed: before.geometries - after.geometries,
      texturesFreed: before.textures - after.textures,
      ...res,
      heapBefore,
    };
    this.history.unshift(entry); this.history.length = Math.min(this.history.length, 12);
    this._set(STATE.UNLOADED, { released: entry });
    return entry;
  }

  /** Samples vertices of the visible meshes in world space, with their colours. */
  _sample(root, max) {
    const meshes = [];
    root.updateMatrixWorld(true);
    root.traverse((o) => { if ((o.isMesh || o.isInstancedMesh) && o.visible && o.geometry?.attributes?.position) meshes.push(o); });
    const total = meshes.reduce((n, m) => n + m.geometry.attributes.position.count, 0);
    if (!total) return null;
    const n = Math.min(max, total);
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), vel = new Float32Array(n * 3);
    const v = new THREE.Vector3(), c = new THREE.Color();
    let k = 0;
    for (const m of meshes) {
      const attr = m.geometry.attributes.position;
      const share = Math.max(1, Math.round((attr.count / total) * n));
      const mat = Array.isArray(m.material) ? m.material[0] : m.material;
      c.copy(mat?.emissive && mat.emissiveIntensity ? mat.emissive : mat?.color || new THREE.Color(0x9ff3ff));
      if (mat?.uniforms?.uColor) c.copy(mat.uniforms.uColor.value);
      if (c.r + c.g + c.b < 0.15) c.set(0x5ad8ff);
      for (let j = 0; j < share && k < n; j++, k++) {
        v.fromBufferAttribute(attr, Math.floor(Math.random() * attr.count)).applyMatrix4(m.matrixWorld);
        pos.set([v.x, v.y, v.z], k * 3);
        col.set([c.r, c.g, c.b], k * 3);
        const d = new THREE.Vector3().randomDirection();
        vel.set([d.x * 0.6, Math.abs(d.y) * 0.8, d.z * 0.6], k * 3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos.subarray(0, k * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col.subarray(0, k * 3), 3));
    const mat = new THREE.PointsMaterial({ size: 0.07, map: dotTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const points = new THREE.Points(geo, mat); points.frustumCulled = false;
    return { points, vel };
  }
}
