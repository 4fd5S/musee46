import { STORY_STEPS, loadResearch } from '../data/content.js';

/**
 * DOM interface of the 3D museum: HUD, exhibit dock (story steps + narration
 * with volume), captions, transcript, guide drawer (navigation without
 * walking), research archives (lazy), dialogs and transition overlays.
 * The full text version of the museum is the team's light pages
 * (salle.html, fiche.html, frise.html): one implementation, not two.
 */

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DIALOGS = ['guide', 'help', 'settings', 'archives'];

export class Interface {
  constructor(app) {
    this.app = app;
    this.exhibit = null; this.room = null; this.step = 0;
    this.captionsOn = true;
    this._bind();
  }

  // ------------------------------------------------------------ loader / start
  loading(p, text) { $('loader-bar').style.width = Math.round(p * 100) + '%'; if (text) $('loader-status').textContent = text; }
  showStart(content) {
    $('loader').classList.add('hidden');
    $('start').classList.remove('hidden');
    const n = content.allExhibits.length, real = content.allExhibits.filter((e) => !e.isFuture).length;
    $('start-data').textContent = `${content.rooms.length} salles · ${real} souvenirs réels · ${n - real} souvenirs imaginés · données oeuvres.json et salles.json`;
    $('btn-begin').focus();
  }
  hideStart() { $('start').classList.add('hidden'); }
  error(msg) { const t = $('toast'); t.className = ''; t.textContent = msg; clearTimeout(this._tt); this._tt = setTimeout(() => t.classList.add('hidden'), 7000); }
  info(msg, ms = 4000) { const t = $('toast'); t.className = 'info'; t.textContent = msg; clearTimeout(this._tt); this._tt = setTimeout(() => t.classList.add('hidden'), ms); }
  fatal(msg) {
    $('loader').classList.remove('hidden');
    $('loader').querySelector('.loader-mark')?.remove();
    $('loader-status').innerHTML = esc(msg) + '<br><br><a class="btn primary" href="salle.html">Visiter le musée sans 3D</a>';
  }

  // ------------------------------------------------------------ intro
  showIntro(on) {
    $('intro-titles').classList.toggle('hidden', !on);
    $('btn-skip-intro').classList.toggle('hidden', !on);
    if (on) { $('intro-titles').querySelectorAll('*').forEach((e) => e.classList.remove('show', 'out')); $('btn-skip-intro').focus({ preventScroll: true }); }
  }
  introCue(id) {
    const q = (s) => $('intro-titles').querySelector(s);
    if (id === 'title') q('.t-title').classList.add('show');
    if (id === 'subtitle') q('.t-sub').classList.add('show');
    if (id === 'line') { q('.t-title').classList.add('out'); q('.t-sub').classList.add('out'); q('.t-line').classList.add('show'); }
    if (id === 'touch') q('.t-line').classList.add('out');
  }

  // ------------------------------------------------------------ hud
  setLocation(kicker, title, { inRoom = false } = {}) {
    $('hud').classList.remove('hidden');
    $('where-kicker').textContent = kicker; $('where-title').textContent = title;
    $('btn-hall').classList.toggle('hidden', !inRoom);
    $('btn-room-voice').classList.toggle('hidden', !inRoom);
    document.title = `${title} · Musée 2046`;
  }
  hideHud() { $('hud').classList.add('hidden'); this.hint(''); $('crosshair').classList.add('hidden'); }
  hint(text) { const h = $('hint'); h.textContent = text; h.classList.toggle('hidden', !text); }
  setLocked(locked) { $('crosshair').classList.toggle('hidden', !locked); }
  setPointerTarget(entry, x, y, locked) {
    const l = $('pointer-label');
    $('crosshair').classList.toggle('active', !!entry);
    if (!entry || !entry.label) { l.classList.add('hidden'); document.body.style.cursor = ''; return; }
    l.textContent = entry.label; l.classList.remove('hidden');
    if (locked) { l.style.left = '50%'; l.style.top = '50%'; } else { l.style.left = x + 'px'; l.style.top = y + 'px'; }
    document.body.style.cursor = locked ? '' : 'pointer';
  }
  setNearHint(ex, mode = null) {
    const n = $('near-hint');
    if (!ex && mode !== 'window') { n.classList.add('hidden'); return; }
    if (mode === 'window') {
      n.classList.remove('future');
      n.innerHTML = 'Fenêtre 2046 → 2066<br><span class="fineprint">Appuyez sur <kbd>Entrée</kbd> pour écouter le mot de la fin · le portail ramène au hall</span>';
    } else {
      n.classList.toggle('future', ex.isFuture);
      n.innerHTML = `${ex.isFuture ? 'Souvenir imaginé · ' : ''}${esc(ex.annee)} · <strong>${esc(ex.titre)}</strong><br><span class="fineprint">Cliquez la vitrine ou appuyez sur <kbd>Entrée</kbd> pour l’explorer</span>`;
    }
    n.classList.remove('hidden');
  }

  // ------------------------------------------------------------ exhibit dock
  showExhibit(ex, room) {
    this.exhibit = ex; this.room = room;
    const d = $('exhibit-dock');
    d.classList.remove('hidden'); d.classList.toggle('future', ex.isFuture);
    document.body.classList.add('docked');
    $('dock-badge').textContent = ex.isFuture ? `${ex.annee} · SOUVENIR IMAGINÉ` : `${ex.annee} · HISTOIRE RÉELLE`;
    $('dock-badge').classList.toggle('future', ex.isFuture);
    $('dock-title').textContent = ex.titre;
    $('dock-fiche').href = `fiche.html?id=${encodeURIComponent(ex.id)}`;
    const steps = $('dock-steps'); steps.innerHTML = '';
    STORY_STEPS.forEach((s, i) => {
      const b = document.createElement('button');
      b.textContent = `${i + 1}. ${s.label}`; b.setAttribute('role', 'tab'); b.dataset.i = i;
      b.addEventListener('click', () => { this.app.narrator.stop(); room.setStep(i); });
      steps.appendChild(b);
    });
    $('ex-prev').disabled = room.stations[0].exhibit.id === ex.id;
    $('ex-next').disabled = room.stations[room.stations.length - 1].exhibit.id === ex.id;
    $('nar-play').title = `Voix : ${this.app.narrator.providerName}. La narration lit le texte affiché.`;
    $('near-hint').classList.add('hidden');
    this.hint('');
    this.setNarrationState('idle');
    $('nar-play').focus({ preventScroll: true });
  }
  updateExhibitStep(i) {
    this.step = i;
    $('dock-steps').querySelectorAll('button').forEach((b, k) => { b.setAttribute('aria-selected', k === i ? 'true' : 'false'); b.tabIndex = k === i ? 0 : -1; });
    $('step-prev').disabled = i === 0; $('step-next').disabled = i === STORY_STEPS.length - 1;
    this._renderTranscript();
  }
  hideExhibit() {
    this.exhibit = null;
    document.body.classList.remove('docked');
    $('exhibit-dock').classList.add('hidden'); $('transcript').classList.add('hidden'); $('captions').classList.add('hidden');
    $('dock-transcript').setAttribute('aria-expanded', 'false');
  }
  _renderTranscript() {
    const ex = this.exhibit; if (!ex) return;
    const s = STORY_STEPS[this.step]; const st = ex.story[s.key];
    let html = `<h3>${esc(s.label)} · ${esc(st.heading)}</h3>`;
    if (ex.isFuture) html += '<p class="c-future"><strong>Souvenir imaginé : ce n’est pas un fait historique.</strong></p>';
    html += `<p>${esc(st.text)}</p>`;
    if (s.key === 'origine') html += '<div id="transcript-sources"></div>';
    $('transcript').innerHTML = html;
    if (s.key === 'origine' && this._sourcesHTML?.id === ex.id) $('transcript-sources').innerHTML = this._sourcesHTML.html;
  }
  /** Fiche d'origine: the research layer (≈ 90 Ko) is fetched only now, and only once. */
  async loadSourcesFor(ex) {
    if (!ex.research) return;
    try {
      const { achievements, sourcesById } = await loadResearch();
      const a = achievements.find((x) => x.id === ex.research.achievement);
      if (!a) return;
      const links = (a.sources || []).map((id) => sourcesById.get(id)).filter(Boolean);
      const html = `<h3>Sources (fiche ${esc(a.id)} · confiance ${esc(a.confidence_level)})</h3><p class="fineprint">${esc(a.confidence_justification)}</p><ul>` +
        links.map((l) => `<li><a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.id)} · ${esc(l.title)}</a> <span class="fineprint">(${esc(l.author)}, ${esc(l.publication_date)})</span></li>`).join('') + '</ul>';
      this._sourcesHTML = { id: ex.id, html };
      const box = $('transcript-sources'); if (box && this.exhibit?.id === ex.id) box.innerHTML = html;
    } catch (e) { console.warn('[sources]', e); }
  }

  setNarrationState(state) {
    const play = $('nar-play'), pause = $('nar-pause'), stop = $('nar-stop');
    if (state === 'playing') { play.disabled = true; pause.disabled = false; pause.textContent = '❚❚ Pause'; stop.disabled = false; }
    else if (state === 'paused') { play.disabled = true; pause.disabled = false; pause.textContent = '▶ Reprendre'; stop.disabled = false; }
    else { play.disabled = false; pause.disabled = true; pause.textContent = '❚❚ Pause'; stop.disabled = true; play.textContent = state === 'ended' ? '↻ Réécouter' : '▶ Écouter'; }
    const rv = $('btn-room-voice');
    rv.textContent = this.app.narrating === 'room' && state === 'playing' ? '■ Arrêter la voix' : '♪ Écouter la salle';
  }
  setNarrationProgress(p) { $('nar-progress').style.width = (p * 100).toFixed(1) + '%'; $('nar-progress').parentElement.setAttribute('aria-valuenow', Math.round(p * 100)); }
  caption(text) { const c = $('captions'); c.textContent = text; c.classList.toggle('hidden', !text || !this.captionsOn); }

  // ------------------------------------------------------------ guide
  buildGuide(content) {
    const list = $('guide-list'); list.innerHTML = '';
    const top = document.createElement('div'); top.className = 'guide-top';
    const hallBtn = document.createElement('button'); hallBtn.className = 'btn small'; hallBtn.textContent = 'Hall des capsules';
    hallBtn.addEventListener('click', () => { this.close('guide'); this.app.returnToHall(); });
    const pinguBtn = document.createElement('button'); pinguBtn.className = 'btn small'; pinguBtn.textContent = 'Le monde de Pingu';
    pinguBtn.addEventListener('click', () => { this.close('guide'); this.app.enterPingu(); });
    top.append(hallBtn, pinguBtn); list.appendChild(top);
    content.rooms.forEach((c) => {
      const box = document.createElement('div'); box.className = 'guide-capsule';
      const color = '#' + c.style.color.toString(16).padStart(6, '0');
      const b = document.createElement('button'); b.className = 'btn small';
      b.innerHTML = `<span class="dot" style="background:${color}"></span><span>Salle ${esc(c.n)} · ${esc(c.name)}</span>`;
      b.addEventListener('click', () => { this.close('guide'); this.app.enterCapsule(c.id); });
      box.appendChild(b);
      const ol = document.createElement('ol');
      c.exhibits.forEach((e) => {
        const li = document.createElement('li'); const eb = document.createElement('button');
        eb.innerHTML = `<span class="yr ${e.isFuture ? 'f' : ''}">${e.annee}</span><span>${esc(e.titre)}${e.isFuture ? ' <em class="c-future">(imaginé)</em>' : ''}</span>`;
        eb.addEventListener('click', () => { this.close('guide'); this.app.enterCapsule(c.id, e.id); });
        li.appendChild(eb); ol.appendChild(li);
      });
      box.appendChild(ol); list.appendChild(box);
    });
  }

  // ------------------------------------------------------------ archives (lazy)
  async openArchives(content) {
    this.open('archives');
    const body = $('archives-body');
    if (body.dataset.loaded) return;
    body.innerHTML = '<p class="fineprint">Chargement des fiches de recherche…</p>';
    try {
      const { achievements, sourcesById } = await loadResearch();
      const linked = new Map(Object.entries(content.links.oeuvre_vers_recherche || {}).map(([o, l]) => [l.achievement, o]));
      let html = '<p class="fineprint">Fiches de recherche du projet (achievements.json et sources.json), chargées seulement à l’ouverture de cette page. Bleu : réel documenté ; orange : scénario futur. Une fiche liée à une œuvre du musée l’indique.</p>';
      if (content.report.conflicts.length) {
        html += '<section><h3>Écarts relevés entre fichiers</h3><ul>' + content.report.conflicts.map((c) => `<li><strong>${esc(c.id)}</strong> (${esc(c.champ)}) : ${esc(c.explication)}</li>`).join('') + '</ul></section>';
      }
      const groups = {};
      for (const a of achievements) (groups[a.capsule] ||= []).push(a);
      const NAMES = { health: 'Santé', technology: 'Numérique', climate: 'Climat', space: 'Espace', society: 'Société', transport: 'Transports (pas encore de salle)', culture: 'Culture (pas encore de salle)' };
      for (const [cap, list] of Object.entries(groups)) {
        html += `<section><h3>${esc(NAMES[cap] || cap)}</h3>`;
        for (const a of list.sort((x, y) => x.year - y.year)) {
          const fut = a.status === 'FUTURE_SCENARIO';
          html += `<article class="${fut ? 'future' : ''}"><h4>${a.year} · ${esc(a.title)}${linked.has(a.id) ? ` <span class="fineprint">(œuvre du musée : ${esc(linked.get(a.id))})</span>` : ''}</h4>`;
          if (fut) html += `<p class="c-future"><strong>${esc(a.disclaimer)}</strong></p>`;
          html += `<dl><dt>Problème</dt><dd>${esc(a.problem)}</dd><dt>Solution</dt><dd>${esc(a.solution)}</dd><dt>Impact</dt><dd>${esc(a.impact)}</dd><dt>Sources · confiance ${esc(a.confidence_level)}</dt><dd>` +
            (a.sources || []).map((id) => { const s = sourcesById.get(id); return s ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(id)}</a>` : esc(id); }).join(' · ') + '</dd></dl></article>';
        }
        html += '</section>';
      }
      body.innerHTML = html; body.dataset.loaded = '1';
    } catch (e) {
      body.innerHTML = '<p>Les archives n’ont pas pu être chargées.</p>';
    }
  }

  // ------------------------------------------------------------ dialogs
  open(id) {
    DIALOGS.forEach((d) => d !== id && $(d).classList.add('hidden'));
    $(id).classList.remove('hidden');
    this.app.controls?.exitLock();
    this._returnFocus = document.activeElement;
    $(id).querySelector('button, a, select, input')?.focus();
  }
  close(id) { $(id).classList.add('hidden'); this._returnFocus?.focus?.({ preventScroll: true }); }
  toggle(id) { $(id).classList.contains('hidden') ? this.open(id) : this.close(id); }
  anyDialogOpen() { return DIALOGS.some((d) => !$(d).classList.contains('hidden')); }
  closeAll() { DIALOGS.forEach((d) => $(d).classList.add('hidden')); }

  // ------------------------------------------------------------ overlays
  async flash(to, dur, color) {
    const f = $('flash');
    if (color !== undefined) f.style.setProperty('--flash', '#' + color.toString(16).padStart(6, '0'));
    f.style.transition = `opacity ${dur}s ease`; f.style.opacity = to;
    await sleep(dur * 1000);
  }
  async fade(to, dur) { const f = $('fade'); f.style.transition = `opacity ${dur}s ease`; f.style.opacity = to; await sleep(dur * 1000); }
  warpLabel(title, sub = '') {
    const w = $('warp-label');
    if (!title) { w.classList.remove('show'); return; }
    w.querySelector('.wl-kicker').textContent = title; w.querySelector('.wl-title').textContent = sub;
    w.classList.add('show');
  }
  oubli(entry) {
    if (!entry || entry.world === 'intro') return;
    const el = $('oubli-note');
    el.textContent = `Oubli · ${entry.label} s’efface : ${entry.geometriesFreed} géométries et ${entry.texturesFreed} textures libérées.`;
    el.classList.add('show'); clearTimeout(this._ot); this._ot = setTimeout(() => el.classList.remove('show'), 4200);
  }
  joystick(active, x, y, jx = 0, jy = 0) {
    const j = $('joystick');
    j.classList.toggle('hidden', !active);
    if (active) { j.style.left = x + 'px'; j.style.top = y + 'px'; j.firstElementChild.style.transform = `translate(${jx * 32}px, ${jy * 32}px)`; }
  }
  setGameMode(on) {
    document.body.classList.toggle('game-mode', on);
  }

  // ------------------------------------------------------------ wiring
  _bind() {
    const app = this.app;
    $('btn-begin').addEventListener('click', () => app.begin({ intro: true }));
    $('btn-begin-skip').addEventListener('click', () => app.begin({ intro: false }));
    $('opt-sound').addEventListener('change', (e) => app.setSound(e.target.checked));
    $('opt-quality').addEventListener('change', (e) => app.setQuality(e.target.value));
    $('btn-skip-intro').addEventListener('click', () => app.skipIntro());
    $('btn-hall').addEventListener('click', () => app.returnToHall());
    $('btn-guide').addEventListener('click', () => this.toggle('guide'));
    $('btn-archives').addEventListener('click', () => app.openArchives());
    $('btn-help').addEventListener('click', () => this.toggle('help'));
    $('btn-settings').addEventListener('click', () => this.toggle('settings'));
    $('btn-sound').addEventListener('click', () => app.setSound(!app.soundOn));
    $('btn-pingu').addEventListener('click', () => app.enterPingu());
    $('btn-room-voice').addEventListener('click', () => app.toggleRoomVoice());
    $('btn-ask-guide').addEventListener('click', () => app.openGuideChat());
    document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => this.close(b.dataset.close)));

    $('dock-close').addEventListener('click', () => this.room?.unfocus());
    $('step-prev').addEventListener('click', () => { app.narrator.stop(); this.room?.setStep(this.step - 1); });
    $('step-next').addEventListener('click', () => { app.narrator.stop(); this.room?.setStep(this.step + 1); });
    $('ex-prev').addEventListener('click', () => this.room?.focusRelative(-1));
    $('ex-next').addEventListener('click', () => this.room?.focusRelative(1));
    $('nar-play').addEventListener('click', () => app.narrateCurrent());
    $('nar-pause').addEventListener('click', () => (app.narrator.state === 'paused' ? app.narrator.resume() : app.narrator.pause()));
    $('nar-stop').addEventListener('click', () => app.narrator.stop());
    $('nar-volume').addEventListener('input', (e) => { app.narrator.volume = parseFloat(e.target.value); $('set-volume').value = e.target.value; });
    $('dock-transcript').addEventListener('click', (e) => {
      const t = $('transcript'); const show = t.classList.contains('hidden');
      t.classList.toggle('hidden', !show); e.currentTarget.setAttribute('aria-expanded', String(show));
    });

    $('set-quality').addEventListener('change', (e) => app.setQuality(e.target.value));
    $('set-motion').addEventListener('change', (e) => app.setReducedMotion(e.target.checked));
    $('set-rate').addEventListener('input', (e) => { app.narrator.rate = parseFloat(e.target.value); });
    $('set-volume').addEventListener('input', (e) => { app.narrator.volume = parseFloat(e.target.value); $('nar-volume').value = e.target.value; });
    $('set-captions').addEventListener('change', (e) => { this.captionsOn = e.target.checked; if (!this.captionsOn) $('captions').classList.add('hidden'); });
  }

  syncSettings({ quality, reducedMotion, sound }) {
    $('set-quality').value = quality; $('opt-quality').value = quality;
    $('set-motion').checked = reducedMotion;
    $('btn-sound').setAttribute('aria-pressed', String(sound)); $('opt-sound').checked = sound;
    $('btn-sound').textContent = sound ? 'Son' : 'Muet';
  }
  setInfo(text) { $('set-info').textContent = text; }
}
