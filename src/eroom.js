/**
 * ÉCO-MÉMOIRE — EROOM monitor (Numérique essentiel · éco-conception).
 *
 * Rule checked at every step of the visit:
 *   newBytes(n) ≤ newBytes(n-1) × 2/3   OR   newBytes(n) ≤ MIN_BYTES
 *
 * What is measured (Resource Timing Level 2, same-origin resources):
 *   transferSize     → bytes that really crossed the network for this step
 *                      (headers + compressed body; 0 when served from cache)
 *   encodedBodySize  → compressed body size, decodedBodySize → uncompressed size
 *   cached           → entries with transferSize 0 and a body (memory/disk cache)
 * A "step" is a logical page: in the 3D museum (single page) each journey
 * stage opens a step and only resources fetched during it are counted, so
 * code and data already downloaded are never counted twice. A real
 * navigation (salle.html, fiche.html, frise.html…) opens a step that includes
 * the document itself. Steps of the session are kept in sessionStorage (this
 * is performance data, separate from content) so the chain continues across
 * pages, and are cleared when the tab is closed.
 * Cross-origin resources without Timing-Allow-Origin report 0: they are
 * counted as "non mesurables" and listed, never silently treated as light.
 */

export const MIN_BYTES = 32 * 1024; // threshold, see README "EROOM"
const KEY = 'eroom-session-v1';

const fmt = (b) => (b >= 1024 * 1024 ? (b / 1048576).toFixed(2) + ' Mo' : b >= 1024 ? (b / 1024).toFixed(1) + ' Ko' : b + ' o');

class Eroom {
  constructor() {
    this.steps = [];
    this.listeners = new Set();
    this.page = location.pathname.split('/').pop() || 'index.html';
    try { this.past = JSON.parse(sessionStorage.getItem(KEY) || '[]'); } catch { this.past = []; }
  }

  init({ firstStep }) {
    if (this.started) return this;
    this.started = true;
    // the first step of a page starts at the navigation itself (time 0)
    this._open(firstStep || `Page ${this.page}`, 0, true);
    const nav = performance.getEntriesByType('navigation')[0];
    if (nav) this._add(nav);
    for (const e of performance.getEntriesByType('resource')) this._add(e);
    try {
      this.observer = new PerformanceObserver((list) => { for (const e of list.getEntries()) this._add(e); this._emit(); });
      this.observer.observe({ type: 'resource', buffered: false });
    } catch { /* very old browser: the initial snapshot is all we have */ }
    try { performance.setResourceTimingBufferSize?.(2000); } catch { /* ignore */ }
    addEventListener('pagehide', () => this._save());
    this._emit();
    return this;
  }

  _open(name, start, pageLoad = false) {
    const prev = this.steps.length ? this.steps[this.steps.length - 1] : this.past[this.past.length - 1] || null;
    if (prev && !prev.closed) prev.closed = true;
    const step = { name, page: this.page, start, pageLoad, transfer: 0, encoded: 0, decoded: 0, requests: 0, cached: 0, unmeasured: 0, files: [], prevTransfer: prev ? prev.transfer : null };
    this.steps.push(step);
    return step;
  }

  /** Opens a new logical step (SPA navigation). */
  step(name) {
    if (!this.started) return;
    const cur = this.steps[this.steps.length - 1];
    if (cur && cur.name === name) return;
    this._open(name, performance.now());
    this._save(); this._emit();
  }

  _add(e) {
    // attribute the entry to the step during which it started
    let step = null;
    for (let i = this.steps.length - 1; i >= 0; i--) if (e.startTime >= this.steps[i].start) { step = this.steps[i]; break; }
    if (!step) step = this.steps[0];
    if (!step) return;
    const key = e.name + '@' + e.startTime.toFixed(1);
    if (step._seen?.has(key)) return;
    (step._seen ||= new Set()).add(key);
    step.requests++;
    const sameOrigin = e.name.startsWith(location.origin);
    const t = e.transferSize || 0, enc = e.encodedBodySize || 0, dec = e.decodedBodySize || 0;
    if (!sameOrigin && t === 0 && dec === 0) step.unmeasured++;
    else if (t === 0 && dec > 0) step.cached++;
    step.transfer += t; step.encoded += enc; step.decoded += dec;
    step.files.push({ url: e.name.replace(location.origin, ''), transfer: t, decoded: dec });
  }

  get current() { return this.steps[this.steps.length - 1]; }

  /** Compliance of a step against the previous one. */
  verdict(step) {
    if (step.prevTransfer === null) return { ok: true, reason: 'référence (première page)' };
    if (step.transfer <= MIN_BYTES) return { ok: true, reason: `≤ seuil de ${fmt(MIN_BYTES)}` };
    const limit = step.prevTransfer * (2 / 3);
    return step.transfer <= limit
      ? { ok: true, reason: `≤ 2/3 de l’étape précédente (${fmt(Math.round(limit))})` }
      : { ok: false, reason: `> 2/3 de l’étape précédente (${fmt(Math.round(limit))}) et > seuil` };
  }

  session() {
    const list = [...this.past, ...this.steps];
    return { steps: list.length, transfer: list.reduce((n, s) => n + s.transfer, 0) };
  }

  _save() {
    try {
      const mine = this.steps.map(({ _seen, files, ...s }) => ({ ...s, files: files.length, ts: Date.now() }));
      sessionStorage.setItem(KEY, JSON.stringify([...this.past, ...mine].slice(-60)));
    } catch { /* storage unavailable: monitoring still works for this page */ }
  }

  on(fn) { this.listeners.add(fn); }
  _emit() { for (const fn of this.listeners) fn(this); }

  /** Plain report for tests and the README. */
  report() {
    return [...this.past, ...this.steps].map((s) => ({ name: s.name, page: s.page, transfer: s.transfer, decoded: s.decoded, requests: s.requests, cached: s.cached, unmeasured: s.unmeasured, prevTransfer: s.prevTransfer, verdict: this.verdict(s) }));
  }
}

export const eroom = new Eroom();
export { fmt as formatBytes };
if (typeof window !== 'undefined') window.__eroom = eroom;

/** Small permanent widget (bottom-left). `extra()` may return memory rows. */
export function mountEcoWidget({ extra } = {}) {
  if (document.getElementById('eco-memoire')) return;
  const style = document.createElement('style');
  style.textContent = `
  #eco-memoire{position:fixed;left:12px;bottom:12px;z-index:30;font:12px/1.45 "Segoe UI",system-ui,sans-serif;color:#dfeaff;
    background:rgba(3,10,22,.78);border:1px solid rgba(120,210,255,.3);border-radius:12px;padding:8px 10px;min-width:210px;max-width:min(300px,calc(100vw - 24px));backdrop-filter:blur(8px)}
  #eco-memoire button{all:unset;cursor:pointer;display:flex;gap:8px;align-items:center;font-weight:700;letter-spacing:.14em;font-size:11px;color:#9ff3ff;width:100%}
  #eco-memoire button:focus-visible{outline:2px solid #9ff3ff;outline-offset:3px;border-radius:4px}
  #eco-memoire dl{display:grid;grid-template-columns:auto 1fr;gap:1px 10px;margin:6px 0 0}
  #eco-memoire dt{color:rgba(210,228,250,.65)} #eco-memoire dd{margin:0;text-align:right;font-variant-numeric:tabular-nums}
  #eco-memoire .ok{color:#7dffb0} #eco-memoire .ko{color:#ff8a8a} #eco-memoire .sep{grid-column:1/-1;border-top:1px solid rgba(255,255,255,.08);margin:4px 0}
  #eco-memoire[data-closed] dl{display:none}
  #eco-memoire .dot{width:8px;height:8px;border-radius:50%;background:#7dffb0;flex:none} #eco-memoire .dot.ko{background:#ff8a8a}
  @media (max-width:720px){#eco-memoire{bottom:auto;top:58px;left:8px;min-width:0}}`;
  document.head.appendChild(style);
  const box = document.createElement('aside');
  box.id = 'eco-memoire';
  box.setAttribute('aria-label', 'Éco-mémoire : poids des pages et mémoire utilisée');
  if (matchMedia('(max-width: 720px)').matches) box.dataset.closed = '';
  box.innerHTML = '<button type="button" aria-expanded="true"><span class="dot"></span><span>ÉCO-MÉMOIRE</span></button><dl></dl>';
  document.body.appendChild(box);
  const btn = box.querySelector('button'), dl = box.querySelector('dl'), dot = box.querySelector('.dot');
  btn.addEventListener('click', () => { const c = box.toggleAttribute('data-closed'); btn.setAttribute('aria-expanded', String(!c)); });
  btn.setAttribute('aria-expanded', String(!box.hasAttribute('data-closed')));
  const row = (k, v, cls = '') => `<dt>${k}</dt><dd class="${cls}">${v}</dd>`;
  const render = () => {
    const cur = eroom.current; if (!cur) return;
    const v = eroom.verdict(cur), ses = eroom.session();
    const red = cur.prevTransfer ? Math.round((1 - cur.transfer / cur.prevTransfer) * 1000) / 10 : null;
    dot.classList.toggle('ko', !v.ok);
    let html = row('Étape', cur.name.length > 26 ? cur.name.slice(0, 25) + '…' : cur.name)
      + row('Transfert de l’étape', fmt(cur.transfer))
      + row('Étape précédente', cur.prevTransfer === null ? '—' : fmt(cur.prevTransfer))
      + row('Réduction', red === null ? 'référence' : `${red} %`)
      + row('Session', `${fmt(ses.transfer)} · ${ses.steps} étapes`)
      + row('Seuil minimal', fmt(MIN_BYTES))
      + row('Objectif EROOM', v.ok ? 'Respecté' : 'Non respecté', v.ok ? 'ok' : 'ko');
    if (cur.unmeasured) html += row('Non mesurables', String(cur.unmeasured));
    const more = extra?.();
    if (more?.length) html += '<span class="sep"></span>' + more.map(([k, val, cls]) => row(k, val, cls)).join('');
    dl.innerHTML = html;
  };
  eroom.on(render);
  setInterval(render, 2000);
  render();
}
