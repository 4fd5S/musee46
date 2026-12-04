import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CameraRig } from './camera.js';
import { WarpTunnel } from './world/portals.js';
import { updateTweens, tween, ease, wait } from './utils/tween.js';
import { RoomManager } from './oubli/roomManager.js';

/**
 * Engine: renderer, post-processing, shared scene, camera rig, the single
 * requestAnimationFrame loop, world switching (with disposal) and the warp
 * transition between worlds.
 */

/**
 * Quality presets. Pixel ratio is capped (never 2× on a 4K screen): render
 * targets of the bloom chain grow with the square of it, and they are the
 * largest GPU allocations of the app (Red Bull: 300 MB budget).
 */
export const QUALITY = {
  high:     { pixelRatio: 1.5,  bloom: true,  bloomScale: 0.5,  msaa: 4 },
  balanced: { pixelRatio: 1.25, bloom: true,  bloomScale: 0.35, msaa: 0 },
  low:      { pixelRatio: 1,    bloom: false, bloomScale: 0.35, msaa: 0 },
};

export function detectWebGL() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

export class Engine {
  constructor(container, { quality = 'balanced' } = {}) {
    this.container = container;
    // antialias off: with post-processing the scene is drawn into an offscreen
    // target, so the canvas' multisample buffer would cost ~15 MB for nothing.
    // Edges are smoothed by MSAA on the scene target instead (high quality only).
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.setAttribute('tabindex', '0');
    this.renderer.domElement.setAttribute('aria-label', 'Vue 3D du musée. Cliquez pour regarder librement, flèches ou WASD pour marcher.');
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    // environment reflections only in "high": the PMREM cube and its programs
    // cost ~16 MB of GPU-process memory (measured), too much for lighter presets
    if (quality === 'high') {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environmentIntensity = 0.35;
      pmrem.dispose();
    }

    this.rig = new CameraRig(innerWidth / innerHeight);
    this.warp = new WarpTunnel();
    this.warpActive = false;

    // 8-bit scene targets (instead of half-float): half the memory, the bloom
    // threshold works on clamped colours, which is enough for this art direction.
    const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.UnsignedByteType, samples: 0 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.renderPass = new RenderPass(this.scene, this.rig.camera);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.85, 0.55, 0.72);
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.world = null;
    this.manager = new RoomManager(this);
    this.running = false;
    this.hooks = [];
    this.clock = new THREE.Clock();
    this.fps = { frames: 0, time: 0, value: 60 };
    this.setQuality(quality);
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  setQuality(name) {
    this.qualityName = name; this.quality = QUALITY[name] || QUALITY.balanced;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, this.quality.pixelRatio));
    this.bloom.enabled = this.quality.bloom;
    this.composer.renderTarget1.samples = this.composer.renderTarget2.samples = this.quality.msaa;
    if (!this.quality.bloom) {
      // the post-processing chain is not used in "low": free its GPU targets
      this.composer.renderTarget1.dispose(); this.composer.renderTarget2.dispose(); this.bloom.dispose();
    }
    this.resize();
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio?.(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    this.bloom.setSize(w * this.quality.bloomScale, h * this.quality.bloomScale);
    this.rig.camera.aspect = w / h; this.rig.camera.updateProjectionMatrix();
    this.warp.setAspect(w / h);
  }

  /** Replaces the current world through the OUBLI manager (no animation). */
  async setWorld(factory, enterArgs) {
    if (this.manager.world) this.manager.dispose();
    const w = await this.manager.load(factory, enterArgs);
    this.manager.activate();
    return w;
  }

  onFrame(fn) { this.hooks.push(fn); }

  /** Single controlled loop: start() never creates a second loop. */
  start() {
    if (this.running) return;
    this.running = true;
    this.clock.getDelta(); // no time jump after a pause
    const loop = () => {
      if (!this.running) return;
      this._raf = requestAnimationFrame(loop);
      const dt = Math.min(this.clock.getDelta(), 0.05);
      this.fps.frames++; this.fps.time += dt;
      if (this.fps.time >= 1) { this.fps.value = this.fps.frames / this.fps.time; this.fps.frames = 0; this.fps.time = 0; }
      updateTweens(dt);
      for (const h of this.hooks) h(dt);
      if (this.warpActive) {
        this.warp.update(dt);
        this.renderPass.scene = this.warp.scene; this.renderPass.camera = this.warp.camera;
      } else {
        this.world?.update?.(dt);
        this.renderPass.scene = this.scene; this.renderPass.camera = this.rig.camera;
      }
      if (this.quality.bloom) this.composer.render();
      else this.renderer.render(this.renderPass.scene, this.renderPass.camera);
    };
    loop();
  }

  /** Stops rendering entirely (Pingu's game, hidden tab). */
  pause() { this.running = false; cancelAnimationFrame(this._raf); }
  resume() { this.start(); }

  /**
   * Transition between worlds, following the OUBLI lifecycle:
   * LEAVING (the old world dissolves) → flash → light tunnel, during which the
   * old world is DISPOSED and the next one LOADED (dynamic import + data) and
   * its shaders compiled → flash → ACTIVE.
   */
  async transition({ color = 0x9ff3ff, makeWorld, enterArgs, ui, audio, reducedMotion = false, label = '', sub = '' }) {
    const m = this.manager;
    if (reducedMotion) {
      await m.leave({ animate: false });
      await ui.fade(1, 0.4);
      m.dispose();
      const w = await m.load(makeWorld, enterArgs);
      await this._compile();
      await ui.fade(0, 0.5);
      m.activate();
      return w;
    }
    audio?.whoosh(2.8, true);
    await m.leave({ animate: true, duration: 0.95 });
    await ui.flash(1, 0.25, color);
    this.warp.setColor(color);
    this.warp.speed = 25;
    this.warpActive = true;
    ui.warpLabel(label, sub);
    ui.flash(0, 0.35, color);
    const accel = tween({ duration: 1.2, easing: ease.inCubic, onUpdate: (k) => { this.warp.speed = 25 + k * 170; } });
    m.dispose();
    const loading = m.load(makeWorld, enterArgs);
    await wait(0.4);
    const w = await loading;
    await this._compile();
    await accel;
    await wait(0.3);
    await ui.flash(1, 0.3, color);
    this.warpActive = false;
    ui.warpLabel('');
    this.renderPass.scene = this.scene; this.renderPass.camera = this.rig.camera;
    tween({ duration: 0.9, onUpdate: (k) => { this.warp.speed = 195 * (1 - k); } });
    ui.flash(0, 0.8, color);
    m.activate();
    return w;
  }

  async _compile() {
    try {
      if (this.renderer.compileAsync) await this.renderer.compileAsync(this.scene, this.rig.camera);
      else this.renderer.compile(this.scene, this.rig.camera);
    } catch (e) { console.warn('[engine] shader precompile skipped', e); }
  }
}
