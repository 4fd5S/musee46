import { cancelTweensOf } from '../utils/tween.js';

/**
 * Everything a room (or the hall, or the intro) owns at runtime besides its
 * Three.js objects: event listeners, timers, temporary DOM, audio and
 * custom clean-up hooks. release() drops all of it deterministically.
 */
export class Scope {
  constructor(name) {
    this.name = name;
    this.ctrl = new AbortController();
    this.timers = new Set();
    this.nodes = new Set();
    this.hooks = [];
    this.released = false;
  }
  /** addEventListener that is removed automatically on release. */
  listen(target, type, fn, opts = {}) { target.addEventListener(type, fn, { ...opts, signal: this.ctrl.signal }); }
  timeout(fn, ms) { const id = setTimeout(() => { this.timers.delete(id); fn(); }, ms); this.timers.add(id); return id; }
  dom(node) { this.nodes.add(node); return node; }
  onRelease(fn) { this.hooks.push(fn); }

  release() {
    if (this.released) return { listeners: 0, timers: 0, nodes: 0, tweens: 0 };
    this.released = true;
    this.ctrl.abort();
    const timers = this.timers.size; this.timers.forEach(clearTimeout); this.timers.clear();
    const nodes = this.nodes.size; this.nodes.forEach((n) => n.remove()); this.nodes.clear();
    const tweens = cancelTweensOf(this);
    for (const h of this.hooks.splice(0)) { try { h(); } catch (e) { console.warn('[oubli]', e); } }
    return { timers, nodes, tweens };
  }
}
