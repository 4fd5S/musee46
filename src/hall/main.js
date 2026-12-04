import * as THREE from 'three';
import { Engine, detectWebGL } from './scene3d.js';
import { Controls } from './controls.js';
import { Picker } from './interactions/raycasting.js';
import { Interface } from './ui/interface.js';
import { AudioEngine } from './audio/sfx.js';
import { Narrator } from './audio/narration.js';
import { loadContent, loadRoom, roomNarration } from './data/content.js';
import { MemoryMonitor } from './perf/memory.js';
import { eroom, mountEcoWidget } from '../eroom.js';
import { wait } from './utils/tween.js';

/**
 * Musée 2046 — orchestration of the visit:
 * Intro → Portal → Hall → Capsule → Room → Exhibit → back to the Hall,
 * with Pingu's corner and the research archives in the hall.
 * Worlds are loaded with dynamic import() (EROOM: each stage only downloads
 * its own code) and released by the OUBLI manager when left (Red Bull).
 */

const worlds = {
  intro: () => import('./world/intro.js').then((m) => m.IntroWorld),
  hall: () => import('./world/museum.js').then((m) => m.HallWorld),
  room: () => import('./world/rooms.js').then((m) => m.RoomWorld),
};

class App {
  constructor() {
    eroom.init({ firstStep: 'Accueil · chargement' });
    this.eroom = eroom;
    this.ui = new Interface(this);
    this.state = 'loading';
    this.busy = false;
    this.soundOn = true;
    this.narrating = null; // 'exhibit' | 'room' | 'window'
    this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const weak = (navigator.hardwareConcurrency || 4) <= 4 || matchMedia('(pointer: coarse)').matches;
    this.qualityName = weak ? 'balanced' : 'high';
  }

  async init() {
    this.ui.loading(0.1, 'Chargement des souvenirs…');
    try {
      this.content = await loadContent();
    } catch (e) {
      console.error(e);
      this.ui.fatal('Les données du musée n’ont pas pu être chargées. La visite sans 3D reste possible.');
      return;
    }
    this.ui.buildGuide(this.content);
    this.ui.loading(0.45, 'Préparation de la scène 3D…');
    if (!detectWebGL()) { this.ui.fatal('Votre navigateur ne permet pas l’affichage 3D (WebGL). Toute l’exposition reste disponible dans la visite sans 3D.'); return; }
    try {
      this.engine = new Engine(document.getElementById('app'), { quality: this.qualityName });
    } catch (e) {
      console.error(e);
      this.ui.fatal('Impossible d’initialiser la 3D sur cet appareil. La visite sans 3D reste disponible.');
      return;
    }
    this.scene = this.engine.scene;
    this.rig = this.engine.rig;
    this.picker = new Picker(this.rig.camera);
    this.audio = new AudioEngine();
    this.narrator = new Narrator();
    this.memory = new MemoryMonitor(this.engine);
    this._wireNarrator();
    this.controls = new Controls(this.rig, this.engine.renderer.domElement, {
      onSelect: (ndc) => this._select(ndc),
      onLockChange: (locked) => { this.ui.setLocked(locked); this._updateHint(); },
    });
    this.controls.onJoystick = (a, x, y, jx, jy) => this.ui.joystick(a, x, y, jx, jy);
    this.controls.reducedMotion = this.reducedMotion;
    this._bindKeys();
    this._bindPingu();

    // OUBLI: every release is logged, shown briefly, and measured
    this.engine.manager.on((ev) => {
      if (ev.released) { this.ui.oubli(ev.released); this.memory.sample(`après oubli · ${ev.released.label}`); }
      if (ev.state === 'ACTIVE') this.memory.sample(`actif · ${this.engine.world?.label}`);
    });

    // the intro world is the living backdrop of the start screen
    const IntroWorld = await worlds.intro();
    const intro = await this.engine.setWorld(() => new IntroWorld(this));
    intro.update(0.001);
    intro.paused = true;
    this.engine.onFrame((dt) => this._frame(dt));
    this.engine.start();
    mountEcoWidget({ extra: () => this.memory.rows() });
    this.ui.loading(1, 'Prêt.');
    this.ui.syncSettings({ quality: this.qualityName, reducedMotion: this.reducedMotion, sound: this.soundOn });
    this.ui.setInfo(`Rendu : ${this.engine.renderer.capabilities.isWebGL2 ? 'WebGL 2' : 'WebGL 1'} · voix : ${this.narrator.providerName}`);
    await wait(0.3);
    this.state = 'start';
    this.ui.showStart(this.content);
    this.memory.sample('écran d’accueil');
    window.__museum = this; // debugging and automated tests
  }

  // ------------------------------------------------------------------ journey
  async begin({ intro = true } = {}) {
    if (this.state !== 'start') return;
    if (this.soundOn) this.audio.start();
    this.ui.hideStart();
    if (intro) {
      // the visitor explicitly asked for the journey: the intro plays even with
      // reduced motion (Échap or "Passer l'intro" skip it at any time)
      this.eroom.step('Introduction');
      this.state = 'intro';
      this.ui.showIntro(true);
      this.engine.world.paused = false;
    } else {
      this.state = 'transition';
      await this._goHall({ label: 'Musée 2046', sub: 'Hall des capsules' });
    }
  }

  onIntroCue(id) { this.ui.introCue(id); }
  onIntroFinished() { if (this.state === 'intro') this._goHall({ label: 'Bienvenue en 2046', sub: 'Hall des capsules' }); }
  skipIntro() { if (this.state === 'intro') this._goHall({ label: 'Musée 2046', sub: 'Hall des capsules' }); }

  async replayIntro() {
    if (this.busy) return;
    this.busy = true; this.state = 'transition'; this._leaveInteractive();
    this.eroom.step('Introduction (revue)');
    const IntroWorld = await worlds.intro();
    await this.engine.transition({ color: 0x9ff3ff, label: 'Retour au point de départ', sub: '2006', ui: this.ui, audio: this.audio, reducedMotion: this.reducedMotion,
      makeWorld: () => new IntroWorld(this) });
    this.ui.hideHud();
    this.state = 'intro'; this.busy = false;
    this.ui.showIntro(true);
  }

  async _goHall({ label, sub, from, fromPingu } = {}) {
    this.busy = true; this.state = 'transition';
    this.ui.showIntro(false);
    this._leaveInteractive();
    this.eroom.step('Hall des capsules');
    await this.engine.transition({
      color: 0x9ff3ff, label, sub, ui: this.ui, audio: this.audio, reducedMotion: this.reducedMotion, enterArgs: { from, fromPingu },
      makeWorld: async () => { const HallWorld = await worlds.hall(); return new HallWorld(this); },
    });
    this.audio.setMood(0.5, 1);
    this.state = 'hall'; this.busy = false;
    this.ui.setLocation('Musée 2046', 'Hall des capsules');
    this._enableInteractive();
  }

  /** Enter a room (optionally focusing one exhibit) from anywhere. */
  async enterCapsule(id, exhibitId = null) {
    if (this.busy) return;
    const room = this.content.rooms.find((c) => c.id === id);
    if (!room) return;
    if (this.state === 'room' && this.engine.world.room.id === id) {
      if (exhibitId) this.engine.world.focus(this.engine.world.stationById(exhibitId));
      return;
    }
    this.busy = true;
    const prev = this.state; this.state = 'transition';
    this._leaveInteractive();
    this.eroom.step(`Salle ${room.name}`);
    // start fetching the room's data and code right away, in parallel with the opening animation
    const preload = Promise.all([loadRoom(room), worlds.room()]);
    if (prev === 'hall' && !this.reducedMotion) {
      const hall = this.engine.world, pod = hall.podFor(id);
      const { pos, look } = hall.approachPose(id, 4.4);
      await this.rig.flyTo(pos, look, { duration: 1.3 });
      this.audio.portalSurge();
      const opening = pod.activate(1.5, hall.scope);
      await wait(0.5);
      const into = pod.group.position.clone().setY(2.1);
      const beyond = into.clone().add(into.clone().setY(0).normalize().multiplyScalar(-6)).setY(2.1);
      await this.rig.flyTo(into, beyond, { duration: 1.3, fov: 105 });
      await opening;
    } else if (prev === 'room' && this.engine.world.focused) {
      await this.engine.world.unfocus();
    }
    let world;
    try {
      world = await this.engine.transition({
        color: room.style.color, label: `Salle ${room.n} · ${room.tagline || room.name}`, sub: room.name,
        ui: this.ui, audio: this.audio, reducedMotion: this.reducedMotion,
        makeWorld: async () => { const [active, RoomWorld] = await preload; return new RoomWorld(this, active); },
      });
    } catch (e) {
      console.error(e); this.busy = false; this.ui.error('Cette salle n’a pas pu être chargée.');
      return this._goHall({ label: 'Musée 2046', sub: 'Hall des capsules' });
    }
    this.audio.setMood(0.35 + (+room.n % 5) * 0.1, [1, 0.84, 0.9, 1.12, 1.06][(+room.n - 1) % 5]);
    this.state = 'room'; this.busy = false;
    this.ui.setLocation(`Salle ${room.n}${room.tagline ? ' · ' + room.tagline : ''}`, room.name, { inRoom: true });
    this._enableInteractive();
    if (exhibitId) { const st = world.stationById(exhibitId); if (st) world.focus(st); }
    else if (!this.reducedMotion) {
      const p = this.rig.position.clone(), f = this.rig.forward(new THREE.Vector3());
      const to = p.clone().addScaledVector(f, 1.6);
      this.rig.flyTo(to, to.clone().addScaledVector(f, 10).setY(2.2), { duration: 1.4 });
    }
  }

  async returnToHall() {
    if (this.busy || this.state === 'hall') return;
    if (this.state === 'intro') { this.skipIntro(); return; }
    if (this.state === 'pingu') { (await import('../pingu.js')).stopPingu(); return; }
    if (this.state !== 'room') return;
    const room = this.engine.world, from = room.room.id;
    this.busy = true;
    if (room.focused) await room.unfocus();
    this._leaveInteractive();
    if (!this.reducedMotion && room.portalWorld) {
      const tgt = room.portalWorld.clone().setY(1.6);
      const dir = room.portalWorld.clone().sub(this.rig.position).setY(0).normalize();
      await this.rig.flyTo(tgt.clone().addScaledVector(dir, -2.2), tgt, { duration: 0.9 });
      this.audio.portalSurge();
      await this.rig.flyTo(tgt.clone().addScaledVector(dir, -0.2), tgt.clone().addScaledVector(dir, 5), { duration: 0.7, fov: 100 });
    }
    this.busy = false;
    await this._goHall({ label: 'Retour au présent', sub: 'Hall des capsules', from });
  }

  // ------------------------------------------------------------------ Pingu
  /**
   * Pingu's corner → the team's existing game (src/pingu.js), unchanged.
   * The hall dissolves and is fully released (OUBLI) and the 3D loop stops
   * while the visitor plays: the game is pure DOM. On return, the hall is
   * rebuilt from the sources, in front of Pingu's corner.
   */
  async enterPingu() {
    if (this.busy || this.state === 'pingu' || this.state === 'start' || this.state === 'loading') return;
    if (this.state === 'room' && this.engine.world.focused) await this.engine.world.unfocus();
    this.busy = true;
    this.state = 'transition';
    this._leaveInteractive();
    this.eroom.step('Le monde de Pingu');
    const gameModule = import('../pingu.js');
    const m = this.engine.manager;
    await m.leave({ animate: !this.reducedMotion, duration: 0.9 });
    await this.ui.flash(1, 0.3, 0xbfeaff);
    m.dispose();
    this.engine.pause();
    this.ui.hideHud();
    this.ui.setGameMode(true);
    const { startPingu } = await gameModule;
    this.state = 'pingu';
    this.busy = false;
    await startPingu(document.getElementById('btn-pingu'));
    this.ui.flash(0, 0.4);
    this.memory.sample('jeu Pingu (3D libérée)');
  }

  _bindPingu() {
    // compatible with the game's own events (pingu:start / pingu:stop)
    addEventListener('pingu:start', () => { this.pinguRunning = true; });
    addEventListener('pingu:stop', () => {
      this.pinguRunning = false;
      // "Rejouer" stops then restarts the game in the same tick: wait before leaving
      setTimeout(() => { if (!this.pinguRunning && this.state === 'pingu') this._returnFromPingu(); }, 60);
    });
  }

  async _returnFromPingu() {
    this.ui.setGameMode(false);
    this.engine.resume();
    this.busy = false;
    await this._goHall({ label: 'Merci Pingu', sub: 'Hall des capsules', fromPingu: true });
  }

  // ------------------------------------------------------------------ archives & guide chat
  openArchives() {
    if (this.room?.focused) return;
    this.eroom.step('Archives de recherche');
    this.ui.openArchives(this.content);
  }

  async openGuideChat() {
    this.controls?.exitLock();
    const { ouvrirGuide } = await import('../guide-widget.js');
    ouvrirGuide();
  }

  // ------------------------------------------------------------------ narration
  _wireNarrator() {
    const n = this.narrator;
    n.on('state', (s) => { this.ui.setNarrationState(s); this.audio?.duck(s === 'playing'); if (s === 'idle' || s === 'ended') this.narrating = s === 'ended' ? this.narrating : null; });
    n.on('progress', (p) => this.ui.setNarrationProgress(p));
    n.on('caption', (t) => this.ui.caption(t));
    n.on('segment', (step) => {
      if (this.narrating !== 'exhibit') return;
      const room = this.engine?.world; if (!room?.focused) return;
      const keys = ['contexte', 'probleme', 'decouverte', 'impact', 'cloture', 'origine'];
      const idx = keys.indexOf(step);
      if (idx >= 0 && idx !== room.focused.step) room.setStep(idx);
    });
    n.on('provider', (name) => this.ui.info(`Voix indisponible : bascule en mode « ${name} ».`));
  }

  narrateCurrent() {
    const room = this.engine.world; if (!room?.focused) return;
    if (this.soundOn) this.audio.start();
    const ex = room.focused.exhibit;
    const start = Math.max(0, Math.min(room.focused.step, ex.narration.length - 1));
    this.narrating = 'exhibit';
    this.narrator.play(ex.narration, start);
  }

  toggleRoomVoice() {
    if (this.state !== 'room') return;
    if (this.narrating === 'room' && this.narrator.state !== 'idle') { this.narrator.stop(); return; }
    if (this.soundOn) this.audio.start();
    this.narrating = 'room';
    this.narrator.play(roomNarration(this.engine.world.active));
  }

  narrateWindow() {
    const w = this.engine.world; if (!w?.active) return;
    this.narrating = 'window';
    const aw = w.active.awareness;
    this.narrator.play([{ step: 'cloture', text: [w.active.cloture, aw?.inspiring_message_2046_to_2066].filter(Boolean).join(' ') }]);
  }

  // ------------------------------------------------------------------ interaction
  _enableInteractive() { this.controls.enabled = true; this.controls.allowLock = true; this._updateHint(); }
  _leaveInteractive() {
    this.controls.enabled = false; this.controls.allowLock = false;
    this.controls.exitLock();
    this.narrator?.stop();
    this.ui.hideExhibit(); this.ui.setNearHint(null); this.ui.setPointerTarget(null); this.ui.hint('');
  }
  _updateHint() {
    if (!this.controls.enabled) return;
    const touch = this.controls.isTouch;
    const base = touch ? 'Joystick à gauche pour marcher · glisser pour regarder · toucher pour ouvrir'
      : this.controls.locked ? 'Regard libre · WASD/flèches pour marcher · clic pour ouvrir · Échap pour libérer la souris'
        : 'Glisser pour regarder · WASD/flèches pour marcher · clic sur une capsule, une vitrine ou le coin de Pingu · H : aide';
    this.ui.hint(base);
  }

  _select(ndc) { if (this.busy) return true; return this.picker.select(ndc); }

  get room() { return this.state === 'room' ? this.engine.world : null; }

  _frame(dt) {
    if (!this.engine.world) return;
    const interactive = (this.state === 'hall' || this.state === 'room') && !this.busy;
    if (interactive) {
      this.controls.update(dt, (p, r) => this.engine.world.collide(p, r));
      const focused = this.state === 'room' && this.engine.world.focused;
      const ndc = this.controls.locked ? new THREE.Vector2(0, 0) : this.controls.pointer;
      const e = this.picker.updateHover(ndc, !this.ui.anyDialogOpen() && !this.rig.cinematic && !focused && !this.controls.drag?.moved);
      const sx = (ndc.x + 1) / 2 * innerWidth, sy = (1 - ndc.y) / 2 * innerHeight;
      this.ui.setPointerTarget(this.controls.isTouch ? null : e, sx, sy, this.controls.locked);
    }
    if (this.state === 'hall' && !this._adapted && this.engine.fps.value < 28 && performance.now() - (this._hallSince ||= performance.now()) > 5000) {
      this._adapted = true;
      if (this.qualityName !== 'low') { this.setQuality(this.qualityName === 'high' ? 'balanced' : 'low'); this.ui.info('Qualité graphique ajustée automatiquement pour garder une navigation fluide.'); }
    }
  }

  _bindKeys() {
    addEventListener('keydown', (e) => {
      if (e.target.closest?.('input, select, textarea, #pingu-layer, #guide-panneau')) return;
      if (this.state === 'pingu') return; // the game owns the keyboard
      const k = e.key;
      const room = this.room;
      if (k === 'Escape') {
        if (this.state === 'intro') { this.skipIntro(); return; }
        if (this.ui.anyDialogOpen()) { this.ui.closeAll(); return; }
        if (room?.focused) { room.unfocus(); return; }
        return;
      }
      if (this.state === 'start' || this.state === 'loading') return;
      if (this.state === 'intro' && (k === ' ' || k === 'Enter')) { e.preventDefault(); this.skipIntro(); return; }
      const onButton = e.target.closest?.('button, a');
      if (k === 'h' || k === 'H' || k === '?') { this.ui.toggle('help'); return; }
      if (k === 'm' || k === 'M') { this.ui.toggle('guide'); return; }
      if (k === 't' || k === 'T') { location.href = 'salle.html'; return; }
      if (k === 'v' || k === 'V') { this.setSound(!this.soundOn); return; }
      if (this.ui.anyDialogOpen() || this.busy) return;
      if ((k === 'r' || k === 'R') && room) { this.returnToHall(); return; }
      if (room?.focused) {
        if (k === 'ArrowRight') { e.preventDefault(); this.narrator.stop(); room.setStep(room.focused.step + 1); }
        else if (k === 'ArrowLeft') { e.preventDefault(); this.narrator.stop(); room.setStep(room.focused.step - 1); }
        else if (k === ' ' && !onButton) { e.preventDefault(); const n = this.narrator; n.state === 'playing' ? n.pause() : n.state === 'paused' ? n.resume() : this.narrateCurrent(); }
        else if (k === 'n' || k === 'N') room.focusRelative(1);
        else if (k === 'p' || k === 'P') room.focusRelative(-1);
        return;
      }
      if ((k === 'Enter' || k === 'e' || k === 'E') && !onButton) {
        e.preventDefault();
        const hovered = this.picker.hovered;
        if (hovered) { hovered.onSelect(); return; }
        if (this.state === 'hall') {
          const hall = this.engine.world;
          const dp = Math.hypot(hall.pingu.position.x - this.rig.position.x, hall.pingu.position.z - this.rig.position.z);
          if (dp < 5.5) { this.enterPingu(); return; }
          const pod = hall.nearestPod(); if (pod) this.enterCapsule(pod.capsule.id);
        }
        if (room?.near) room.focus(room.near);
        else if (room?.nearWindow) this.narrateWindow();
        return;
      }
      if (room && (k === 'n' || k === 'N')) room.focusRelative(1);
      if (room && (k === 'p' || k === 'P')) room.focusRelative(-1);
    });
  }

  // ------------------------------------------------------------------ settings
  setSound(on) {
    this.soundOn = on;
    if (on) this.audio?.start();
    this.audio?.setMuted(!on);
    if (!on) this.narrator?.stop();
    this.ui.syncSettings({ quality: this.qualityName, reducedMotion: this.reducedMotion, sound: on });
  }
  setQuality(q) {
    this.qualityName = q; this.engine?.setQuality(q);
    this.ui.syncSettings({ quality: q, reducedMotion: this.reducedMotion, sound: this.soundOn });
  }
  setReducedMotion(on) {
    this.reducedMotion = on; if (this.controls) this.controls.reducedMotion = on;
    this.ui.syncSettings({ quality: this.qualityName, reducedMotion: on, sound: this.soundOn });
  }
}

const app = new App();
app.init();
