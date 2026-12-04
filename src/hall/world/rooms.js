import * as THREE from 'three';
import { buildExhibitModel, animateModel, fresnelMaterial } from './models.js';
import { createPortal } from './portals.js';
import { HoloPanel, makeTextSprite } from '../ui/holoPanel.js';
import { DustField, makeStars } from '../effects/particles.js';
import { disposeObject } from '../utils/dispose.js';
import { tween, ease } from '../utils/tween.js';
import { Scope } from '../oubli/scope.js';
import { FUTURE_COLOR, STORY_STEPS } from '../data/content.js';

/**
 * Exhibition room = one entry of salles.json, its exhibits = its oeuvres.
 * Four architectures, so no two rooms feel like the same template:
 *   corridor  (Santé: warm clinic light · Numérique: data racks) → walk forward in time
 *   ring      (Espace: open sky, the exhibits orbit the visitor)
 *   grove     (Climat: organic arches, plants, water floor)
 *   hemicycle (Société: an agora with tiers, the exhibits face the visitor)
 * Real memories carry the room colour; imagined ones are orange wireframes,
 * beyond a "2026 · aujourd'hui" gate. The 2046 wall closes the visit and
 * holds the portal home.
 */

const H = 7;

function wallMaterial(color, pattern, cylinder = false) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(color) }, uPattern: { value: pattern }, uCyl: { value: cylinder ? 1 : 0 } },
    vertexShader: `varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `
      uniform float uTime; uniform vec3 uColor; uniform float uPattern; uniform float uCyl; varying vec3 vW;
      float hexd(vec2 p){ p = abs(p); return max(dot(p, normalize(vec2(1.0,1.73))), p.x); }
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
      void main(){
        vec2 q = uCyl > 0.5 ? vec2(atan(vW.x, vW.z) * 11.5, vW.y) : vec2(vW.x + vW.z, vW.y);
        float y = vW.y / ${H.toFixed(1)};
        vec3 base = uColor * 0.04 + vec3(0.006,0.01,0.02);
        float m = 0.0;
        if (uPattern < 0.5) { // clinic: soft hexagons, warm
          vec2 g = q * 1.4; vec2 r = vec2(1.0,1.73); vec2 a = mod(g, r) - r*0.5; vec2 b = mod(g - r*0.5, r) - r*0.5;
          vec2 c = dot(a,a) < dot(b,b) ? a : b; m = smoothstep(0.47, 0.5, hexd(c)) * 0.35;
          base = mix(base, vec3(0.09,0.06,0.055), 0.6);
        } else if (uPattern < 1.5) { // datacenter: racks + blinking leds
          vec2 cell = floor(q * vec2(3.0, 6.0)); float led = step(0.82, h(cell)) * (0.5 + 0.5*sin(uTime*3.0 + h(cell)*20.0));
          vec2 f = fract(q * vec2(3.0, 6.0)); m = led * smoothstep(0.2,0.0,length(f-0.5)) * 2.0 + smoothstep(0.96,1.0,fract(q.x*0.75))*0.5;
        } else if (uPattern < 2.5) { // biosphere: slow organic waves
          m = smoothstep(0.94,1.0, sin(q.x*0.8 + sin(q.y*1.3 + uTime*0.25)*1.6)) * 0.35;
        } else { // agora: warm horizontal courses of stone
          m = smoothstep(0.92,1.0, sin(q.y*3.2)) * 0.3 + smoothstep(0.985,1.0, sin(q.x*0.9))*0.15;
          base = mix(base, vec3(0.08,0.055,0.03), 0.6);
        }
        vec3 col = base + uColor * m * (1.0 - y*0.6);
        col += uColor * smoothstep(0.04,0.0,y) * 0.6;
        gl_FragColor = vec4(col, 1.0);
      }`,
    side: THREE.BackSide,
  });
}

function floorMaterial(color, kind) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uKind: { value: kind } },
    vertexShader: `varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uTime; uniform float uKind; varying vec3 vW;
      void main(){
        vec3 col;
        if (uKind > 1.5) { // water floor (grove)
          float r = length(vW.xz);
          float w = sin(r * 3.0 - uTime * 1.2) * 0.5 + sin(vW.x * 2.1 + uTime * 0.7) * 0.25 + sin(vW.z * 1.7 - uTime * 0.9) * 0.25;
          col = vec3(0.01,0.035,0.03) + uColor * (0.05 + smoothstep(0.6, 1.0, w) * 0.12);
        } else if (uKind > 0.5) { // concentric (ring, hemicycle)
          float r = length(vW.xz);
          float ring = smoothstep(0.96,1.0, 1.0 - abs(fract(r * 0.5) - 0.5) * 2.0);
          col = vec3(0.01,0.014,0.03) + uColor * ring * 0.12 + uColor * exp(-r * 0.25) * 0.08;
        } else { // grid (corridor)
          vec2 g = abs(fract(vW.xz*0.5)-0.5);
          float grid = smoothstep(0.485,0.5,max(g.x,g.y));
          col = vec3(0.008,0.014,0.03) + uColor*grid*0.12 + uColor * exp(-abs(vW.x)*2.2) * 0.08;
        }
        gl_FragColor = vec4(col,1.0);
      }`,
  });
}

export class RoomWorld {
  /** @param active result of loadRoom(): the room's own data (dropped by OUBLI on leave) */
  constructor(app, active) {
    this.app = app;
    this.active = active;
    this.capsule = active.room;
    this.room = active.room;
    this.name = 'room:' + active.room.id;
    this.label = `Salle ${active.room.name}`;
    this.scope = new Scope(this.name);
    this.root = new THREE.Group();
    this.stations = [];
    this.colliders = [];
    this.panels = [];
    this.time = 0;
    this.focused = null;
    this.near = null;
    this.layout = active.room.style.layout;
    this._plan();
    this._build();
  }

  // ------------------------------------------------------------------ layout
  /** Computes station frames, spawn, window and bounds for the room's architecture. */
  _plan() {
    const n = this.active.exhibits.length;
    const P = []; // { pos, yaw } — local +z of a station faces the visitor
    if (this.layout === 'corridor') {
      this.L = Math.max(24, 16 + 3.8 * (n - 1));
      const L = this.L;
      for (let i = 0; i < n; i++) {
        const side = i % 2 ? 1 : -1;
        P.push({ pos: new THREE.Vector3(side * 4.4, 0, L / 2 - 7.5 - i * 3.8), yaw: side > 0 ? -Math.PI / 2 : Math.PI / 2 });
      }
      this.spawn = { pos: new THREE.Vector3(0, 1.65, L / 2 - 1.4), look: new THREE.Vector3(0, 2.4, 0) };
      this.windowAt = { pos: new THREE.Vector3(0, 0, -L / 2 + 0.15), yaw: 0 };
      this.banner = { pos: new THREE.Vector3(0, 4.8, L / 2 - 4.6), yaw: 0 };
    } else {
      // ring: full circle of exhibits around the visitor; grove & hemicycle: an arc in front
      const ring = this.layout === 'ring';
      this.R = ring ? 9 : 8.5;
      const a0 = ring ? THREE.MathUtils.degToRad(-140) : THREE.MathUtils.degToRad(-78);
      const a1 = ring ? THREE.MathUtils.degToRad(140) : THREE.MathUtils.degToRad(78);
      for (let i = 0; i < n; i++) {
        const a = n > 1 ? a0 + (i / (n - 1)) * (a1 - a0) : 0;
        const pos = new THREE.Vector3(Math.sin(a) * this.R, 0, -Math.cos(a) * this.R + (ring ? 0 : 1));
        const yaw = Math.atan2(-pos.x, (ring ? 0 : 1.5) - pos.z);
        P.push({ pos, yaw, a });
      }
      this.spawn = ring
        ? { pos: new THREE.Vector3(0, 1.65, 6.2), look: new THREE.Vector3(0, 2.2, -4) }
        : { pos: new THREE.Vector3(0, 1.65, 6.6), look: new THREE.Vector3(0, 2.2, -5) };
      this.windowAt = ring ? { pos: new THREE.Vector3(0, 0, 10.6), yaw: Math.PI } : { pos: new THREE.Vector3(0, 0, 10.2), yaw: Math.PI };
      this.banner = { pos: new THREE.Vector3(0, 4.6, -3.6), yaw: 0 };
    }
    this.plan = P;
  }

  _build() {
    const r = this.root, room = this.room, st = room.style;
    this._buildShell();
    r.add(new THREE.HemisphereLight(new THREE.Color(st.light), 0x040608, this.layout === 'ring' ? 0.55 : 0.85));
    const key = new THREE.DirectionalLight(st.light, room.id === 'sante' || room.id === 'climat' ? 1.1 : 0.5);
    key.position.set(3, 9, 4); r.add(key);
    this._buildTimeline();
    this.active.exhibits.forEach((e, i) => this._buildStation(e, i));
    this._buildBanner();
    this._buildWindow2046();
    this._buildAtmosphere();
  }

  _buildShell() {
    const r = this.root, st = this.room.style;
    if (this.layout === 'corridor') {
      const L = this.L, W = 14;
      this.wallMat = wallMaterial(st.color, st.pattern);
      const walls = new THREE.Mesh(new THREE.BoxGeometry(W, H, L), [this.wallMat, this.wallMat, new THREE.MeshBasicMaterial({ color: 0x020305, side: THREE.BackSide }), new THREE.MeshBasicMaterial({ visible: false }), this.wallMat, this.wallMat]);
      walls.position.y = H / 2; r.add(walls);
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, L), floorMaterial(st.color, 0)); floor.rotation.x = -Math.PI / 2; r.add(floor); this.floorMat = floor.material;
      // ceiling light: warm soft panels for the clinic, thin cyan lines for the data hall
      if (st.atmosphere === 'clinic') {
        for (let z = -L / 2 + 3; z < L / 2 - 1; z += 4.5) {
          const panel = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.6), new THREE.MeshBasicMaterial({ color: 0xffe6d2, toneMapped: false, transparent: true, opacity: 0.55 }));
          panel.rotation.x = Math.PI / 2; panel.position.set(0, H - 0.02, z); r.add(panel);
        }
      } else {
        [-3.5, 0, 3.5].forEach((x) => {
          const strip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, L - 2), new THREE.MeshBasicMaterial({ color: x ? st.color : 0xffffff, toneMapped: false, transparent: true, opacity: x ? 0.7 : 0.35 }));
          strip.position.set(x, H - 0.05, 0); r.add(strip);
        });
      }
      this.bounds = (p, rad) => { p.x = THREE.MathUtils.clamp(p.x, -W / 2 + 0.6, W / 2 - 0.6); p.z = THREE.MathUtils.clamp(p.z, -L / 2 + 1.2, L / 2 - 0.6); };
    } else {
      const R = 11.5;
      const floor = new THREE.Mesh(new THREE.CircleGeometry(R, 96), floorMaterial(st.color, this.layout === 'grove' ? 2 : 1));
      floor.rotation.x = -Math.PI / 2; r.add(floor); this.floorMat = floor.material;
      const edge = new THREE.Mesh(new THREE.TorusGeometry(R, 0.03, 6, 160), new THREE.MeshBasicMaterial({ color: st.color, toneMapped: false })); edge.rotation.x = Math.PI / 2; edge.position.y = 0.02; r.add(edge);
      if (this.layout !== 'ring') {
        this.wallMat = wallMaterial(st.color, st.pattern, true);
        const wall = new THREE.Mesh(new THREE.CylinderGeometry(R, R, H + 2, 96, 1, true), this.wallMat);
        wall.position.y = (H + 2) / 2; r.add(wall);
        const ceil = new THREE.Mesh(new THREE.CircleGeometry(R, 64), new THREE.MeshBasicMaterial({ color: 0x020203 })); ceil.rotation.x = Math.PI / 2; ceil.position.y = H + 2; r.add(ceil);
      }
      this.bounds = (p) => { const d = Math.hypot(p.x, p.z), lim = R - 1.2; if (d > lim) { p.x *= lim / d; p.z *= lim / d; } };
    }
  }

  _buildTimeline() {
    const room = this.room, ex = this.active.exhibits;
    const firstF = ex.findIndex((e) => e.isFuture);
    const col = (e) => (e.isFuture ? FUTURE_COLOR : room.style.color);
    const mkDot = (pos, e) => {
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.2, 32), new THREE.MeshBasicMaterial({ color: col(e), toneMapped: false }));
      dot.rotation.x = -Math.PI / 2; dot.position.copy(pos).setY(0.012); this.root.add(dot);
      const s = makeTextSprite(String(e.annee), { height: 0.22, color: e.isFuture ? '#ffbf80' : '#ffffff' });
      s.position.copy(pos).setY(0.26); this.root.add(s);
    };
    if (this.layout === 'corridor') {
      const L = this.L, zStart = L / 2 - 3, zEnd = -L / 2 + 5;
      const zGate = firstF > 0 ? (this.plan[firstF - 1].pos.z + this.plan[firstF].pos.z) / 2 : null;
      const strip = (z0, z1, c) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.14, Math.abs(z0 - z1)), new THREE.MeshBasicMaterial({ color: c, toneMapped: false })); m.rotation.x = -Math.PI / 2; m.position.set(0, 0.01, (z0 + z1) / 2); this.root.add(m); };
      if (zGate !== null) { strip(zStart, zGate, room.style.color); strip(zGate, zEnd, FUTURE_COLOR); } else strip(zStart, zEnd, room.style.color);
      ex.forEach((e, i) => mkDot(new THREE.Vector3(0, 0, this.plan[i].pos.z), e));
      if (zGate !== null) this._gate(new THREE.Vector3(0, 0, zGate), 0, 5.2);
    } else {
      // an arc of light linking the exhibits, at the visitor's side of the stations
      const rr = this.R - 2.4;
      const zOff = this.layout === 'ring' ? 0 : 1;
      const pts = (a0, a1) => { const out = []; for (let k = 0; k <= 48; k++) { const a = a0 + (k / 48) * (a1 - a0); out.push(new THREE.Vector3(Math.sin(a) * rr, 0.012, -Math.cos(a) * rr + zOff)); } return out; };
      const arc = (a0, a1, c) => { const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts(a0, a1)), 64, 0.05, 6); this.root.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: c, toneMapped: false }))); };
      const A = this.plan.map((p) => p.a);
      const aGate = firstF > 0 ? (A[firstF - 1] + A[firstF]) / 2 : null;
      if (aGate !== null) { arc(A[0], aGate, room.style.color); arc(aGate, A[A.length - 1], FUTURE_COLOR); } else arc(A[0], A[A.length - 1], room.style.color);
      ex.forEach((e, i) => mkDot(new THREE.Vector3(Math.sin(A[i]) * rr, 0, -Math.cos(A[i]) * rr + zOff), e));
      if (aGate !== null) {
        const gp = new THREE.Vector3(Math.sin(aGate) * (this.R - 1.2), 0, -Math.cos(aGate) * (this.R - 1.2) + zOff);
        this._gate(gp, Math.atan2(-gp.x, zOff - gp.z) + Math.PI / 2, 1.5);
      }
    }
  }

  /** The "2026 · today" threshold between documented history and imagined memories. */
  _gate(pos, yaw, radius) {
    const g = new THREE.Group(); g.position.copy(pos); g.rotation.y = yaw; this.root.add(g);
    const arch = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.06, 12, 96, Math.PI), new THREE.MeshBasicMaterial({ color: 0xffd2a0, toneMapped: false }));
    g.add(arch);
    const veil = new THREE.Mesh(new THREE.CircleGeometry(radius - 0.05, 64, 0, Math.PI), fresnelMaterial(FUTURE_COLOR, { opacity: 0.25, intensity: 0.6 }));
    veil.material.uniforms.uOpacity.value = 0.12; g.add(veil); this.veil = veil;
    const line = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, 0.05), new THREE.MeshBasicMaterial({ color: 0xffd2a0, toneMapped: false }));
    line.rotation.x = -Math.PI / 2; line.position.y = 0.014; g.add(line);
    const t1 = makeTextSprite('2026 · AUJOURD’HUI', { height: radius > 3 ? 0.42 : 0.24, color: '#ffffff', weight: 700 });
    t1.position.set(0, radius * 0.88, 0); g.add(t1);
    const t2 = makeTextSprite('Au-delà : souvenirs imaginés, pas des faits', { height: radius > 3 ? 0.26 : 0.15, color: '#ffbf80' });
    t2.position.set(0, radius * 0.8 - (radius > 3 ? 0.45 : 0.25), 0); g.add(t2);
  }

  _buildStation(e, i) {
    const room = this.room, frame = this.plan[i];
    const col = e.isFuture ? FUTURE_COLOR : room.style.color;
    const g = new THREE.Group(); g.position.copy(frame.pos); g.rotation.y = frame.yaw; this.root.add(g);

    const ped = new THREE.Group(); ped.position.set(-0.95, 0, 0); g.add(ped);
    const stepMat = new THREE.MeshStandardMaterial({ color: room.id === 'societe' ? 0x1a140c : 0x0b1322, metalness: 0.6, roughness: 0.35 });
    [[0.85, 0], [0.68, 0.16]].forEach(([rr, y]) => {
      const s = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr + 0.04, 0.16, 40), stepMat); s.position.y = y + 0.08; ped.add(s);
      const edge = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.01, 6, 64), new THREE.MeshBasicMaterial({ color: col, toneMapped: false })); edge.rotation.x = Math.PI / 2; edge.position.y = y + 0.16; ped.add(edge);
    });
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.5, 32), stepMat); column.position.y = 0.57; ped.add(column);
    const glassMat = fresnelMaterial(col, { opacity: 0.6, intensity: 1.0 });
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 1.5, 40, 1, true), glassMat); glass.position.y = 1.57; ped.add(glass);
    const capTop = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.015, 6, 64), new THREE.MeshBasicMaterial({ color: col, toneMapped: false })); capTop.rotation.x = Math.PI / 2; capTop.position.y = 2.32; ped.add(capTop);
    const model = buildExhibitModel(e, room.style.color, FUTURE_COLOR);
    model.position.y = 1.5; model.scale.setScalar(0.95); ped.add(model);
    const light = new THREE.PointLight(col, 6, 5, 2); light.position.set(0, 2.6, 0); ped.add(light);

    const label = new HoloPanel({ width: 1.1, height: 0.38, px: 384, color: col });
    label.drawLabel({ kicker: `${e.annee} · ${e.typeLabel}`, title: e.titre, sub: '', badge: e.isFuture ? 'IMAGINÉ' : 'RÉEL', badgeColor: col });
    label.freeze(); label.mesh.position.set(-0.95, 0.62, 0.92); g.add(label.mesh);

    // the story panel: drawn at low resolution while idle, upgraded when focused (Red Bull)
    const panel = new HoloPanel({ width: 1.6, height: 2.0, px: 512, color: col });
    panel.mesh.position.set(0.95, 1.72, -0.05); panel.mesh.rotation.y = -0.16; g.add(panel.mesh);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.06, 0.06), new THREE.MeshBasicMaterial({ color: col, toneMapped: false }));
    foot.position.set(0.95, 0.66, -0.05); foot.rotation.y = -0.16; g.add(foot);
    panel.drawExhibit({ exhibit: e, stepIndex: -1, steps: STORY_STEPS });

    const hit = new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.6, 1.6), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.set(0, 1.3, 0); g.add(hit);

    const station = { exhibit: e, index: i, group: g, ped, model, glassMat, light, panel, label, hover: 0, focus: 0, step: -1, color: col };
    this.stations.push(station); this.panels.push(panel, label);
    this.app.picker.register(hit, {
      kind: 'exhibit', data: e, label: `${e.annee} · ${e.titre}`, maxDistance: 10,
      onHover: (v) => { station.pointed = v; if (v) this.app.audio?.hover(); },
      onSelect: () => this.focus(station),
    });
    g.updateMatrixWorld(true);
    const w = (x, z) => new THREE.Vector3(x, 0, z).applyMatrix4(g.matrixWorld);
    for (const [x, z, rr] of [[-0.95, 0, 0.95], [0.95, -0.05, 0.6], [0.4, -0.05, 0.4], [1.5, -0.05, 0.4]]) { const p = w(x, z); this.colliders.push({ x: p.x, z: p.z, r: rr }); }
  }

  _buildBanner() {
    const a = this.active, room = this.room;
    const banner = new HoloPanel({ width: 6.6, height: 3.6, px: 1024, color: room.style.color });
    banner.drawBoard({
      kicker: `Salle ${room.n} · ${room.name} · ${room.exhibits.length} souvenirs, de ${room.yearRange[0]} à ${room.yearRange[1]}`,
      title: room.intro,
      paragraphs: [{ t: a.ouverture }],
    });
    banner.freeze(); banner.mesh.position.copy(this.banner.pos); banner.mesh.rotation.y = this.banner.yaw;
    this.root.add(banner.mesh); this.panels.push(banner);
  }

  _buildWindow2046() {
    const a = this.active, room = this.room, aw = a.awareness;
    const g = new THREE.Group(); g.position.copy(this.windowAt.pos); g.rotation.y = this.windowAt.yaw; this.root.add(g);
    const mk = (w, h, px, x, y, draw, accent) => { const p = new HoloPanel({ width: w, height: h, px, color: accent }); draw(p); p.freeze(); p.mesh.position.set(x, y, 0); g.add(p.mesh); this.panels.push(p); return p; };
    mk(6.2, 2.9, 1024, 0, 4.9, (p) => p.drawBoard({
      kicker: 'Fenêtre 2046 → 2066 · le mot de la fin',
      title: aw?.inspiring_message_2046_to_2066 || room.name,
      paragraphs: [{ t: a.cloture }, ...(aw ? [{ h: 'À retenir', t: aw.awareness_messages.map((m) => '• ' + m).join('\n') }] : [])],
    }), 0xffffff);
    if (aw) {
      mk(2.6, 2.6, 512, -4.6, 2.1, (p) => p.drawBoard({ kicker: 'Encore à résoudre', title: 'Problèmes restants', paragraphs: [{ t: aw.remaining_problems.map((m) => '• ' + m).join('\n') }] }), FUTURE_COLOR);
      mk(2.6, 2.6, 512, 4.6, 2.1, (p) => p.drawBoard({ kicker: 'Dès aujourd’hui', title: 'Ce que chacun peut faire', paragraphs: [{ t: aw.actions_today.map((m) => '• ' + m).join('\n') }] }), room.style.color);
    }
    const portal = createPortal({ radius: 1.4, color: room.style.color, tube: 0.05 });
    portal.position.set(0, 1.6, 0.25); g.add(portal); this.portal = portal;
    const lab = makeTextSprite('Retour au hall des capsules', { height: 0.2, color: '#ffffff' });
    lab.position.set(0, 3.17, 0.7); g.add(lab);
    this.app.picker.register(portal.userData.membrane, {
      kind: 'portal', label: 'Retour au hall', maxDistance: 10,
      onHover: (v) => { portal.userData.mem.uniforms.uIntensity.value = v ? 1.2 : 0.7; },
      onSelect: () => this.app.returnToHall(),
    });
    portal.userData.mem.uniforms.uIntensity.value = 0.7;
    g.updateMatrixWorld(true);
    this.portalWorld = new THREE.Vector3(0, 0, 0.25).applyMatrix4(g.matrixWorld);
    this.windowWorld = g.position.clone();
  }

  _buildAtmosphere() {
    const room = this.room, at = room.style.atmosphere, r = this.root;
    const box = this.layout === 'corridor' ? [13, H, this.L - 1] : [22, H, 22];
    this.dust = new DustField({ count: 380, size: box, color: room.style.accent, pointSize: at === 'clinic' ? 0.08 : 0.05, opacity: 0.55, speed: at === 'biosphere' ? 0.22 : 0.1 });
    r.add(this.dust.points);
    if (at === 'observatory') {
      r.add(makeStars(2200, 70, 0xe3ecff));
      const planet = new THREE.Mesh(new THREE.SphereGeometry(3.2, 48, 32), new THREE.MeshStandardMaterial({ color: 0x5a6fd0, emissive: 0x1a2a6a, emissiveIntensity: 0.7, roughness: 0.6 }));
      planet.position.set(-24, 13, -34); r.add(planet); this.spinner = planet;
      const ring = new THREE.Mesh(new THREE.RingGeometry(4.2, 6, 96), new THREE.MeshBasicMaterial({ color: 0xcbd8ff, side: THREE.DoubleSide, transparent: true, opacity: 0.45 }));
      ring.rotation.x = 1.25; ring.position.copy(planet.position); r.add(ring);
      const glassFloor = new THREE.Mesh(new THREE.RingGeometry(3, 3.15, 96), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, toneMapped: false }));
      glassFloor.rotation.x = -Math.PI / 2; glassFloor.position.y = 0.015; r.add(glassFloor);
    } else if (at === 'biosphere') {
      // organic ribs overhead and plants along the wall
      for (let i = 0; i < 7; i++) {
        const rib = new THREE.Mesh(new THREE.TorusGeometry(10.5, 0.06, 8, 80, Math.PI), new THREE.MeshStandardMaterial({ color: 0x6b5a3a, roughness: 0.8, emissive: 0x1d2a12, emissiveIntensity: 0.6 }));
        rib.rotation.y = (i / 7) * Math.PI; rib.scale.y = 0.75; r.add(rib);
      }
      // low shrubs and tall grasses (instanced: two draw calls for 110 plants)
      const shrubMat = new THREE.MeshStandardMaterial({ color: 0x5f8f45, roughness: 0.85, emissive: 0x0e2a0a, emissiveIntensity: 0.5, flatShading: true });
      const shrubs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.55, 0), shrubMat, 70);
      const grassMat = new THREE.MeshStandardMaterial({ color: 0x9bbf5a, roughness: 0.8, emissive: 0x1a2a08, emissiveIntensity: 0.5 });
      const grass = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.01, 0.04, 1.6, 4), grassMat, 40);
      const d = new THREE.Object3D();
      for (let i = 0; i < 70; i++) { const a = (i / 70) * Math.PI * 2, rr = 10.2 + Math.random() * 0.9; d.position.set(Math.sin(a) * rr, 0.25, Math.cos(a) * rr); d.scale.set(0.7 + Math.random(), 0.5 + Math.random() * 0.7, 0.7 + Math.random()); d.rotation.set(0, Math.random() * 3, 0); d.updateMatrix(); shrubs.setMatrixAt(i, d.matrix); }
      for (let i = 0; i < 40; i++) { const a = Math.random() * Math.PI * 2, rr = 9.8 + Math.random() * 1.2; d.position.set(Math.sin(a) * rr, 0.8, Math.cos(a) * rr); d.scale.set(1, 0.6 + Math.random() * 0.8, 1); d.rotation.set((Math.random() - 0.5) * 0.4, 0, (Math.random() - 0.5) * 0.4); d.updateMatrix(); grass.setMatrixAt(i, d.matrix); }
      r.add(shrubs, grass);
      const sun = new THREE.DirectionalLight(0xfff2cc, 0.9); sun.position.set(-4, 12, 2); r.add(sun);
    } else if (at === 'agora') {
      // stepped tiers behind the exhibits, like an amphitheatre
      const tierMat = new THREE.MeshStandardMaterial({ color: 0x2a2014, roughness: 0.85, emissive: 0x140c04, emissiveIntensity: 0.6 });
      for (let k = 0; k < 4; k++) {
        const t = new THREE.Mesh(new THREE.CylinderGeometry(10.2 + k * 0.4, 10.2 + k * 0.4, 0.35 * (k + 1), 64, 1, true, Math.PI * 0.5, Math.PI), tierMat);
        t.position.y = 0.175 * (k + 1); t.material.side = THREE.DoubleSide; r.add(t);
      }
      [2.2, 3.4].forEach((rr) => { const t = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.03, 8, 96), new THREE.MeshBasicMaterial({ color: 0xffd28a, toneMapped: false })); t.rotation.x = Math.PI / 2; t.position.set(0, H + 1.6, 0); r.add(t); });
      const mosaic = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.32, 64), new THREE.MeshBasicMaterial({ color: 0xffc857, toneMapped: false, transparent: true, opacity: 0.6 }));
      mosaic.rotation.x = -Math.PI / 2; mosaic.position.set(0, 0.016, 1); r.add(mosaic);
    } else if (at === 'datacenter') {
      const rack = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 4.2, 0.9), new THREE.MeshStandardMaterial({ color: 0x0a1622, metalness: 0.6, roughness: 0.4, emissive: 0x02303a, emissiveIntensity: 0.5 }), 12);
      const d = new THREE.Object3D(); let k = 0;
      for (let z = -this.L / 2 + 3; z < this.L / 2 - 2 && k < 12; z += 3.8, k++) { d.position.set((k % 2 ? 1 : -1) * 6.4, 2.1, z + 1.9); d.updateMatrix(); rack.setMatrixAt(k, d.matrix); }
      rack.count = k; r.add(rack);
      const cubes = new THREE.Group();
      for (let i = 0; i < 14; i++) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 0.25), new THREE.MeshBasicMaterial({ color: 0x38d6e8, wireframe: true, transparent: true, opacity: 0.6 })); c.position.set((Math.random() - 0.5) * 6, 4 + Math.random() * 2, (Math.random() - 0.5) * (this.L - 6)); cubes.add(c); }
      r.add(cubes); this.cubes = cubes;
    }
  }

  // ------------------------------------------------------------------ lifecycle
  enter() {
    const s = this.app.scene, st = this.room.style;
    s.background = new THREE.Color(st.fog);
    s.fog = this.layout === 'ring' ? new THREE.FogExp2(st.fog, 0.006) : new THREE.Fog(st.fog, 9, (this.L || 26) + 10);
    this.app.rig.setFov(62);
    this.app.rig.setPose(this.spawn.pos.clone(), this.spawn.look.clone());
  }

  stationById(id) { return this.stations.find((s) => s.exhibit.id === id); }

  /** Camera framing: the story panel is the hero, the exhibit stands beside it. */
  focusPose(st) {
    const cam = this.app.rig.camera, g = st.group;
    g.updateMatrixWorld(true);
    const W = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(g.matrixWorld);
    if (cam.aspect < 1) {
      const halfH = Math.atan(Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.aspect);
      const dist = Math.max(2.2, 0.92 / Math.tan(halfH));
      return { pos: W(1.25, 1.62, dist), look: W(0.95, 1.45, 0) };
    }
    return { pos: W(0.55, 1.62, 2.35), look: W(0.55, 1.5, 0) };
  }

  async focus(st, step = 0) {
    if (!st || this.focused === st) return;
    if (this.focused) this._unfocusVisual(this.focused);
    else this.returnPose = { pos: this.app.rig.position.clone(), yaw: this.app.rig.yaw, pitch: this.app.rig.pitch };
    this.focused = st;
    this.app.controls.exitLock();
    this.app.audio?.select();
    this.app.eroom?.step(`Vitrine · ${st.exhibit.titre}`);
    // high resolution only for the panel being read
    st.panel.setResolution(1024);
    const { pos, look } = this.focusPose(st);
    this.app.ui.showExhibit(st.exhibit, this);
    this.setStep(step, { silent: true });
    tween({ duration: 0.8, easing: ease.outCubic, owner: this.scope, onUpdate: (k) => { st.focus = k; } });
    await this.app.rig.flyTo(pos, look, { duration: this.app.reducedMotion ? 0.01 : 1.4 });
    if (this.focused === st) this.app.rig.cinematic = true;
  }

  setStep(i, { silent = false } = {}) {
    const st = this.focused; if (!st) return;
    i = THREE.MathUtils.clamp(i, 0, STORY_STEPS.length - 1);
    st.step = i;
    if (!silent && !this.app.reducedMotion) tween({ duration: 0.35, owner: this.scope, onUpdate: (k) => { st.panel.material.opacity = 0.35 + 0.65 * k; } });
    st.panel.drawExhibit({ exhibit: st.exhibit, stepIndex: i, steps: STORY_STEPS });
    this.app.ui.updateExhibitStep(i);
    if (STORY_STEPS[i].key === 'origine') this.app.ui.loadSourcesFor(st.exhibit);
    if (!silent) this.app.audio?.tick();
  }

  _unfocusVisual(st) {
    st.step = -1;
    st.panel.setResolution(512);
    st.panel.drawExhibit({ exhibit: st.exhibit, stepIndex: -1, steps: STORY_STEPS });
    tween({ duration: 0.6, owner: this.scope, onUpdate: (k) => { st.focus = 1 - k; } });
  }

  async unfocus() {
    const st = this.focused; if (!st) return;
    this.focused = null;
    this.app.narrator.stop();
    this.app.ui.hideExhibit();
    this._unfocusVisual(st);
    const rp = this.returnPose;
    this.app.rig.cinematic = false;
    if (rp) {
      const look = rp.pos.clone().add(new THREE.Vector3(-Math.sin(rp.yaw), Math.tan(rp.pitch), -Math.cos(rp.yaw)));
      await this.app.rig.flyTo(rp.pos, look, { duration: this.app.reducedMotion ? 0.01 : 1.0 });
    }
    this.app.rig.cinematic = false;
  }

  focusRelative(delta) {
    const cur = this.focused ? this.focused.index : delta > 0 ? -1 : this.stations.length;
    const next = this.stations[cur + delta];
    if (next) this.focus(next);
  }

  update(dt) {
    this.time += dt; const t = this.time;
    if (this.wallMat) this.wallMat.uniforms.uTime.value = t;
    if (this.floorMat) this.floorMat.uniforms.uTime.value = t;
    const cam = this.app.rig.position;
    let near = null, best = 4.2;
    const fwd = this.app.rig.forward(new THREE.Vector3());
    const wp = new THREE.Vector3();
    for (const st of this.stations) {
      st.group.getWorldPosition(wp);
      const dx = wp.x - cam.x, dz = wp.z - cam.z, d = Math.hypot(dx, dz);
      const facing = (dx * fwd.x + dz * fwd.z) / (d || 1);
      if (d < best && facing > -0.15) { best = d; near = st; }
    }
    // near the 2046 wall: offer the closing words
    const dWin = Math.hypot(this.windowWorld.x - cam.x, this.windowWorld.z - cam.z);
    const nearWindow = !near && dWin < (this.layout === 'corridor' ? 6.5 : 3.4);
    if (this.focused) near = null;
    if (near !== this.near || nearWindow !== this.nearWindow) {
      this.near = near; this.nearWindow = nearWindow;
      if (near) this.app.audio?.hover();
      this.app.ui.setNearHint(near ? near.exhibit : null, nearWindow && !this.focused ? 'window' : null);
    }
    const rm = this.app.reducedMotion ? 0.25 : 1;
    for (const st of this.stations) {
      const target = st.pointed || st === this.near ? 1 : 0;
      st.hover += (target - st.hover) * (1 - Math.exp(-8 * dt));
      const k = Math.max(st.hover, st.focus);
      st.model.rotation.y += dt * (0.35 + k * 0.9) * rm;
      st.model.position.y = 1.5 + Math.sin(t * 1.4 + st.index) * 0.04 * rm + k * 0.12;
      st.model.scale.setScalar(0.95 + st.focus * 0.2);
      animateModel(st.model, t);
      st.glassMat.uniforms.uTime.value = t;
      st.glassMat.uniforms.uIntensity.value = 1.0 + st.hover * 1.4 - st.focus * 0.55;
      st.light.intensity = 6 + k * 14;
      if (st.step < 0) st.panel.material.opacity = 0.72 + k * 0.28;
    }
    this.portal.userData.update(t, 0);
    if (this.veil) this.veil.material.uniforms.uTime.value = t;
    if (this.spinner) this.spinner.rotation.y += dt * 0.05;
    if (this.cubes) this.cubes.children.forEach((c, i) => { c.rotation.x += dt * 0.3; c.rotation.y += dt * (0.2 + i * 0.01); });
    this.dust.update(dt);
    if (!this.leaving && Math.hypot(cam.x - this.portalWorld.x, cam.z - this.portalWorld.z) < 1.25) { this.leaving = true; this.app.returnToHall(); }
  }

  collide(p, rad) {
    this.bounds(p, rad);
    for (const c of this.colliders) {
      const dx = p.x - c.x, dz = p.z - c.z, dd = Math.hypot(dx, dz), m = c.r + rad;
      if (dd < m && dd > 1e-4) { p.x = c.x + (dx / dd) * m; p.z = c.z + (dz / dd) * m; }
    }
    p.y = 1.65;
    return p;
  }

  /** OUBLI · LEAVING: narration and pointer targets go first. */
  onLeave() {
    this.app.narrator.stop();
    this.app.ui.hideExhibit();
    this.app.ui.setNearHint(null);
    this.app.picker.clear();
  }

  /** OUBLI · DISPOSING: every GPU resource, listener, tween and reference of the room. */
  dispose() {
    const scope = this.scope.release();
    this.panels.forEach((p) => p.dispose());
    const gpu = disposeObject(this.root);
    this.stations = []; this.panels = []; this.colliders = [];
    this.active = null; this.focused = null; this.near = null; this.dust = null; this.portal = null;
    return { ...gpu, ...scope };
  }
}
