import * as THREE from 'three';
import { CapsulePod } from './capsules.js';
import { createPortal } from './portals.js';
import { fresnelMaterial, buildPenguin } from './models.js';
import { Scope } from '../oubli/scope.js';
import { HoloPanel, makeTextSprite } from '../ui/holoPanel.js';
import { DustField } from '../effects/particles.js';
import { disposeObject } from '../utils/dispose.js';
import { FUTURE_COLOR } from '../data/content.js';

/**
 * STAGE 2 — The capsule hall.
 * A circular gallery: glowing floor, glass light-pillars, a chronological
 * frieze of all 21 exhibits running round the wall (2006 → 2046), the
 * "thread of time" column in the centre, and the seven capsule pods.
 */

const R = 24;            // hall radius
const POD_R = 12;        // capsule ring radius
const SPAWN = new THREE.Vector3(0, 1.65, 19.5);

function floorMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uR: { value: R } },
    vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `
      uniform float uTime; uniform float uR; varying vec2 vP;
      float line(float x, float w){ return 1.0 - smoothstep(0.0, w, abs(fract(x) - 0.5) * 2.0 - (1.0 - w)); }
      void main(){
        float r = length(vP); float a = atan(vP.y, vP.x);
        vec3 base = mix(vec3(0.012,0.03,0.07), vec3(0.004,0.01,0.025), r / uR);
        float rings = smoothstep(0.96, 1.0, 1.0 - abs(fract(r / 2.0) - 0.5) * 2.0) ;
        float rad = smoothstep(0.985, 1.0, cos(a * 24.0)) * smoothstep(3.0, 6.0, r);
        float pulse = exp(-pow((r - mod(uTime * 4.0, uR + 8.0)) * 0.9, 2.0));
        float centre = exp(-r * 0.22) * 0.35;
        vec3 col = base + vec3(0.15,0.55,1.0) * (rings * 0.22 + rad * 0.12) * (0.6 + pulse * 1.6) + vec3(0.2,0.6,1.0) * centre;
        col += vec3(0.25,0.75,1.0) * smoothstep(uR - 0.6, uR - 0.1, r) * 0.6;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

function wallMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: `varying vec2 vUv; varying vec3 vP; void main(){ vUv = uv; vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform float uTime; varying vec2 vUv; varying vec3 vP;
      void main(){
        float y = vUv.y;
        vec3 col = mix(vec3(0.02,0.06,0.13), vec3(0.003,0.008,0.02), y);
        float strips = smoothstep(0.985, 1.0, abs(sin(vUv.x * 3.14159 * 56.0)));
        col += vec3(0.1,0.4,0.9) * strips * (1.0 - y) * 0.25;
        col += vec3(0.2,0.6,1.0) * smoothstep(0.03, 0.0, y) * 0.8;
        float band = smoothstep(0.02, 0.0, abs(y - 0.62));
        col += vec3(0.3,0.75,1.0) * band * 0.6;
        gl_FragColor = vec4(col, 1.0);
      }`,
    side: THREE.BackSide,
  });
}

export class HallWorld {
  constructor(app) {
    this.app = app;
    this.name = 'hall';
    this.label = 'Hall des capsules';
    this.scope = new Scope('hall');
    this.root = new THREE.Group();
    this.pods = [];
    this.colliders = [];
    this.panels = [];
    this.time = 0;
    this._build();
  }

  _build() {
    const r = this.root, content = this.app.content;
    // floor + walls + ceiling
    this.floorMat = floorMaterial();
    const floor = new THREE.Mesh(new THREE.CircleGeometry(R, 96), this.floorMat);
    floor.rotation.x = -Math.PI / 2; r.add(floor);
    this.wallMat = wallMaterial();
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 14, 96, 1, true), this.wallMat);
    wall.position.y = 7; r.add(wall);
    const ceil = new THREE.Mesh(new THREE.CircleGeometry(R, 64), new THREE.MeshBasicMaterial({ color: 0x01040b }));
    ceil.rotation.x = Math.PI / 2; ceil.position.y = 14; r.add(ceil);
    [8, 14, 20].forEach((rr, i) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.05, 8, 160), new THREE.MeshBasicMaterial({ color: i === 1 ? 0xbfefff : 0x3aa8ff, toneMapped: false }));
      ring.rotation.x = Math.PI / 2; ring.position.y = 13.2 - i * 0.4; r.add(ring);
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(R - 0.5, 36, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1d5aa0, wireframe: true, transparent: true, opacity: 0.08 }));
    dome.scale.y = 0.3; dome.position.y = 13; r.add(dome);

    // glass light-pillars
    const pillarCore = new THREE.CylinderGeometry(0.06, 0.06, 12, 8);
    const pillarGlass = new THREE.CylinderGeometry(0.45, 0.45, 12, 24, 1, true);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0x7fe6ff, toneMapped: false });
    const glassMat = fresnelMaterial(0x4bb8ff, { opacity: 0.6, intensity: 0.9 });
    this.pillarGlass = glassMat;
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2 + Math.PI / 28;
      const p = new THREE.Group();
      p.add(new THREE.Mesh(pillarCore, coreMat));
      p.add(new THREE.Mesh(pillarGlass, glassMat));
      p.position.set(Math.sin(a) * (R - 1.4), 6, Math.cos(a) * (R - 1.4));
      r.add(p);
    }

    // lighting
    r.add(new THREE.HemisphereLight(0x5aa8ff, 0x02040a, 0.9));
    const top = new THREE.DirectionalLight(0xbfe4ff, 0.6); top.position.set(0, 20, 6); r.add(top);

    // central "thread of time"
    this._buildTimeColumn(content);

    // chronological frieze on the wall
    this._buildFrieze(content);

    // capsule pods
    const n = content.capsules.length;
    content.capsules.forEach((c, i) => {
      // pods spread from 60° to 300°; the arrival side (0°) stays open for the visitor
      const a = THREE.MathUtils.degToRad(60) + (n > 1 ? i / (n - 1) : 0.5) * THREE.MathUtils.degToRad(240);
      const pod = new CapsulePod(c, { reducedMotion: this.app.reducedMotion });
      pod.group.position.set(-Math.sin(a) * POD_R, 0, Math.cos(a) * POD_R);
      pod.group.rotation.y = Math.atan2(-pod.group.position.x, -pod.group.position.z) + Math.PI;
      r.add(pod.group);
      this.pods.push(pod);
      this.colliders.push({ x: pod.group.position.x, z: pod.group.position.z, r: 2.05 });
      this.app.picker.register(pod.hit, {
        kind: 'capsule', data: c, label: `Salle ${c.n} · ${c.name}`, maxDistance: 16,
        onHover: (v) => { pod.setHover(v); if (v) this.app.audio?.hover(); },
        onSelect: () => this.app.enterCapsule(c.id),
      });
    });
    this.colliders.push({ x: 0, z: 0, r: 3.4 });

    this._buildPinguCorner();
    this._buildArchivesKiosk();

    // arrival portal (replay intro)
    const portal = createPortal({ radius: 2.2, color: 0x5ad8ff });
    portal.position.set(0, 2.6, R - 0.35); portal.rotation.y = Math.PI;
    r.add(portal); this.portal = portal;
    const plab = makeTextSprite('Portail d’arrivée · revoir l’introduction', { height: 0.28, color: '#bfefff' });
    plab.position.set(0, 5.4, R - 0.6); r.add(plab);
    this.app.picker.register(portal.userData.membrane, {
      kind: 'portal', label: 'Revoir l’introduction', maxDistance: 9,
      onHover: (v) => { portal.userData.mem.uniforms.uIntensity.value = v ? 1.1 : 0.6; },
      onSelect: () => this.app.replayIntro(),
    });

    this.dust = new DustField({ count: 700, size: [44, 12, 44], color: 0x8fd8ff, pointSize: 0.05, opacity: 0.55, speed: 0.12 });
    r.add(this.dust.points);
  }

  _buildTimeColumn(content) {
    const g = new THREE.Group(); this.column = g; this.root.add(g);
    const stepMat = new THREE.MeshStandardMaterial({ color: 0x0a1322, metalness: 0.8, roughness: 0.25 });
    [[3.2, 0], [2.6, 0.2], [2.0, 0.4]].forEach(([rr, y]) => {
      const s = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr + 0.08, 0.2, 64), stepMat); s.position.y = y + 0.1; g.add(s);
      const e = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.015, 6, 128), new THREE.MeshBasicMaterial({ color: 0x7fe6ff, toneMapped: false })); e.rotation.x = Math.PI / 2; e.position.y = y + 0.2; g.add(e);
    });
    const yOf = (year) => 0.9 + ((year - 2006) / 40) * 10.5;
    const y26 = yOf(2026);
    const beam = (y0, y1, color) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, y1 - y0, 16, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, toneMapped: false }));
      m.position.y = (y0 + y1) / 2; g.add(m);
      const halo = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, y1 - y0, 24, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
      halo.position.y = (y0 + y1) / 2; g.add(halo);
    };
    beam(0.6, y26, 0x5ad8ff);
    beam(y26, yOf(2046) + 0.4, FUTURE_COLOR);
    // "today" ring
    const today = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.025, 8, 96), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
    today.rotation.x = Math.PI / 2; today.position.y = y26; g.add(today);
    const spin = new THREE.Group(); g.add(spin); this.columnSpin = spin;
    [2006, 2016, 2026, 2036, 2046].forEach((yr, i) => {
      const s = makeTextSprite(yr === 2026 ? '2026 · aujourd’hui' : String(yr), { height: 0.34, color: yr > 2026 ? '#ffbf80' : '#bfefff' });
      const a = i * 1.3;
      s.position.set(Math.cos(a) * 2.2, yOf(yr), Math.sin(a) * 2.2); spin.add(s);
    });
    // one light per exhibit, at its year, angle by capsule
    const sph = new THREE.SphereGeometry(0.11, 16, 12);
    content.capsules.forEach((c, ci) => {
      c.exhibits.forEach((e, k) => {
        const a = (ci / content.capsules.length) * Math.PI * 2 + k * 0.25;
        const m = new THREE.Mesh(sph, new THREE.MeshBasicMaterial({ color: e.isFuture ? FUTURE_COLOR : c.style.color, toneMapped: false }));
        m.position.set(Math.cos(a) * 0.95, yOf(e.annee), Math.sin(a) * 0.95); spin.add(m);
        const link = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.95, 4), new THREE.MeshBasicMaterial({ color: 0xbfefff, transparent: true, opacity: 0.4 }));
        link.position.set(Math.cos(a) * 0.47, yOf(e.annee), Math.sin(a) * 0.47); link.rotation.z = Math.PI / 2; link.rotation.y = -a; spin.add(link);
      });
    });
    const lt = new THREE.PointLight(0x7fe6ff, 30, 14, 2); lt.position.y = 4; g.add(lt);
    const cap = makeTextSprite('Le fil des souvenirs · 2006 → 2046', { height: 0.38, color: '#ffffff' });
    cap.position.y = yOf(2046) + 1.1; g.add(cap);
  }

  _buildFrieze(content) {
    const items = content.allExhibits;
    // the frieze runs round the wall in chronological order, leaving the arrival side free
    const start = THREE.MathUtils.degToRad(50), span = THREE.MathUtils.degToRad(260);
    items.forEach((e, j) => {
      const room = content.rooms.find((c) => c.id === e.salle);
      const a = start + (j / Math.max(1, items.length - 1)) * span;
      const col = e.isFuture ? FUTURE_COLOR : room.style.color;
      const p = new HoloPanel({ width: 2.3, height: 1.25, px: 320, color: col });
      p.drawLabel({
        kicker: `${e.annee} · ${room.name}`,
        title: e.titre,
        sub: e.isFuture ? 'Souvenir imaginé' : 'Histoire réelle',
        badge: e.isFuture ? 'IMAGINÉ' : 'RÉEL', badgeColor: col,
      });
      p.freeze();
      const rr = R - 0.25;
      p.mesh.position.set(-Math.sin(a) * rr, 3.4 + (j % 2) * 1.55, Math.cos(a) * rr);
      p.mesh.lookAt(0, p.mesh.position.y, 0);
      this.root.add(p.mesh); this.panels.push(p);
      this.app.picker.register(p.mesh, {
        kind: 'frieze', label: `${e.annee} · ${e.titre}`, maxDistance: 18,
        onHover: (v) => { p.mesh.scale.setScalar(v ? 1.06 : 1); },
        onSelect: () => this.app.enterCapsule(e.salle, e.id),
      });
    });
  }

  /** PINGU'S CORNER — a small round play area at the side of the hall. */
  _buildPinguCorner() {
    const g = new THREE.Group(); this.pingu = g; this.root.add(g);
    const a = THREE.MathUtils.degToRad(28), r = 17.6;
    g.position.set(-Math.sin(a) * r, 0, Math.cos(a) * r);
    g.rotation.y = Math.atan2(-g.position.x, -g.position.z); // local +z faces the centre of the hall
    const ice = 0xbfeaff;
    const plat = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.6, 0.22, 64), new THREE.MeshStandardMaterial({ color: 0x0d2235, metalness: 0.3, roughness: 0.35 }));
    plat.position.y = 0.11; g.add(plat);
    const top = new THREE.Mesh(new THREE.CircleGeometry(2.45, 64), new THREE.MeshStandardMaterial({ color: 0x3d6580, roughness: 0.4, metalness: 0.1, emissive: 0x06121c, emissiveIntensity: 0.5 }));
    top.rotation.x = -Math.PI / 2; top.position.y = 0.225; g.add(top);
    this.pinguRing = new THREE.Mesh(new THREE.TorusGeometry(2.5, 0.025, 8, 128), new THREE.MeshBasicMaterial({ color: ice, toneMapped: false }));
    this.pinguRing.rotation.x = Math.PI / 2; this.pinguRing.position.y = 0.24; g.add(this.pinguRing);
    // dashed entrance ring that turns above the platform
    this.pinguDash = new THREE.Group();
    for (let i = 0; i < 24; i++) {
      const d = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, 0.06), new THREE.MeshBasicMaterial({ color: ice, toneMapped: false }));
      const aa = i / 24 * Math.PI * 2; d.position.set(Math.cos(aa) * 1.6, 0, Math.sin(aa) * 1.6); d.rotation.y = -aa; this.pinguDash.add(d);
    }
    this.pinguDash.position.y = 0.32; g.add(this.pinguDash);
    // snow blocks
    [[-1.6, -0.6], [1.5, -0.9], [-1.1, -1.5]].forEach(([x, z], i) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.35 + i * 0.12, 0.5), new THREE.MeshStandardMaterial({ color: 0xa9c4d6, roughness: 0.8 }));
      b.position.set(x, 0.22 + (0.35 + i * 0.12) / 2, z); b.rotation.y = i; g.add(b);
    });
    this.penguin = buildPenguin(); this.penguin.position.set(0, 0.23, 0.2); this.penguin.rotation.y = 0; g.add(this.penguin);
    // chevrons pointing down: the interaction point
    this.pinguArrow = new THREE.Group();
    for (let i = 0; i < 2; i++) {
      const ch = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 6, 3, Math.PI * 2), new THREE.MeshBasicMaterial({ color: 0xffd84f, toneMapped: false }));
      ch.rotation.z = -Math.PI / 2; ch.scale.set(1, 1, 0.4); ch.position.y = i * 0.22; this.pinguArrow.add(ch);
    }
    this.pinguArrow.position.set(0, 2.15, 0.2); g.add(this.pinguArrow);
    const sign = new HoloPanel({ width: 3.4, height: 1.5, px: 640, color: ice });
    sign.drawBoard({
      kicker: 'Mini-jeu · 60 secondes',
      title: 'Le monde de Pingu',
      paragraphs: [{ t: 'Aide Pingu à sauver cinq fragments de mémoire avant que l’Oubli ne les efface. Clic ou Entrée pour jouer.' }],
    });
    sign.freeze(); sign.mesh.position.set(0, 3.35, -1.2); g.add(sign.mesh); this.panels.push(sign);
    this.pinguLight = new THREE.PointLight(ice, 6, 7, 2); this.pinguLight.position.set(0, 2.6, 1.2); g.add(this.pinguLight);
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 4.2, 12), new THREE.MeshBasicMaterial({ visible: false })); hit.position.y = 2; g.add(hit);
    this.pinguHover = 0; this.pinguHoverTarget = 0;
    this.app.picker.register(hit, {
      kind: 'pingu', label: 'Le monde de Pingu · jouer', maxDistance: 16,
      onHover: (v) => { this.pinguHoverTarget = v ? 1 : 0; if (v) this.app.audio?.hover(); },
      onSelect: () => this.app.enterPingu(),
    });
    this.colliders.push({ x: g.position.x, z: g.position.z, r: 2.7 });
  }

  /** Research archives: a kiosk that opens the sourced files (loaded on demand). */
  _buildArchivesKiosk() {
    const g = new THREE.Group(); this.root.add(g);
    const a = THREE.MathUtils.degToRad(-28), r = 17.6;
    g.position.set(-Math.sin(a) * r, 0, Math.cos(a) * r);
    g.rotation.y = Math.atan2(-g.position.x, -g.position.z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 1.0, 6), new THREE.MeshStandardMaterial({ color: 0x0b1424, metalness: 0.7, roughness: 0.3 }));
    base.position.y = 0.5; g.add(base);
    const edge = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.012, 6, 6), new THREE.MeshBasicMaterial({ color: 0xdfe8ff, toneMapped: false })); edge.rotation.x = Math.PI / 2; edge.rotation.z = Math.PI / 6; edge.position.y = 1.0; g.add(edge);
    const screen = new HoloPanel({ width: 2.0, height: 1.3, px: 512, color: 0xdfe8ff });
    screen.drawBoard({ kicker: 'Centre de documentation', title: 'Archives de recherche', paragraphs: [{ t: 'Les fiches sourcées du projet, leurs sources et les écarts relevés entre fichiers. Clic ou Entrée pour consulter.' }] });
    screen.freeze(); screen.mesh.position.set(0, 1.9, 0); screen.mesh.rotation.x = -0.2; g.add(screen.mesh); this.panels.push(screen);
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 2.6, 8), new THREE.MeshBasicMaterial({ visible: false })); hit.position.y = 1.3; g.add(hit);
    this.app.picker.register(hit, {
      kind: 'archives', label: 'Archives de recherche', maxDistance: 14,
      onHover: (v) => { screen.mesh.scale.setScalar(v ? 1.05 : 1); },
      onSelect: () => this.app.openArchives(),
    });
    this.colliders.push({ x: g.position.x, z: g.position.z, r: 1.3 });
  }

  /** Pose in front of Pingu's corner (arrival after the game). */
  pinguPose() {
    const p = this.pingu.position.clone(); const dir = p.clone().setY(0).normalize();
    const pos = p.clone().addScaledVector(dir, -5.4); pos.y = 1.65;
    return { pos, look: p.clone().setY(1.2) };
  }

  enter({ from, fromPingu } = {}) {
    const s = this.app.scene;
    s.background = new THREE.Color(0x01030a);
    s.fog = new THREE.FogExp2(0x020814, 0.018);
    this.app.rig.setFov(62);
    if (fromPingu) { const { pos, look } = this.pinguPose(); this.app.rig.setPose(pos, look); return; }
    if (from) {
      // returning from a capsule: stand in front of it, facing the centre
      const pod = this.pods.find((p) => p.capsule.id === from);
      if (pod) {
        pod.reset();
        const pos = pod.group.position.clone().multiplyScalar(1.5); pos.y = 1.65;
        this.app.rig.setPose(pos, new THREE.Vector3(0, 2, 0));
        return;
      }
    }
    this.app.rig.setPose(SPAWN.clone(), new THREE.Vector3(0, 2.6, 0));
  }

  podFor(id) { return this.pods.find((p) => p.capsule.id === id); }

  /** Pose in front of a pod, for guided navigation and the entry animation. */
  approachPose(id, dist = 4.6) {
    const pod = this.podFor(id);
    const dir = pod.group.position.clone().setY(0).normalize();
    const pos = pod.group.position.clone().addScaledVector(dir, dist); pos.y = 1.65;
    return { pos, look: pod.group.position.clone().setY(2.1) };
  }

  update(dt) {
    this.time += dt;
    const t = this.time, cam = this.app.rig.position;
    this.floorMat.uniforms.uTime.value = t;
    this.pillarGlass.uniforms.uTime.value = t;
    if (!this.app.reducedMotion) this.columnSpin.rotation.y += dt * 0.12;
    this.portal.userData.update(t, 0);
    // Pingu's corner: waddle, turning entrance ring, bobbing chevrons; approach highlights it
    const dp = Math.hypot(this.pingu.position.x - cam.x, this.pingu.position.z - cam.z);
    const ph = Math.max(this.pinguHoverTarget, dp < 5.5 ? 1 : 0);
    this.pinguHover += (ph - this.pinguHover) * (1 - Math.exp(-6 * dt));
    const rm = this.app.reducedMotion ? 0.2 : 1;
    this.pinguDash.rotation.y += dt * (0.4 + this.pinguHover * 1.5) * rm;
    this.pinguArrow.position.y = 2.15 + Math.sin(t * 3) * 0.12 * rm;
    this.penguin.rotation.z = Math.sin(t * 4) * 0.08 * rm;
    this.penguin.rotation.y = Math.sin(t * 0.7) * 0.5 * rm;
    this.penguin.userData.wings.forEach((w, i) => { w.rotation.z = (i ? -1 : 1) * (0.15 + this.pinguHover * Math.abs(Math.sin(t * 8)) * 0.5); });
    this.pinguLight.intensity = 6 + this.pinguHover * 10;
    this.pinguRing.material.color.setHSL(0.55, 1, 0.75 + this.pinguHover * 0.2);
    // approach highlight: a pod within reach and in view is highlighted even without pointing at it
    for (const pod of this.pods) {
      const d = pod.group.position.distanceTo(new THREE.Vector3(cam.x, 0, cam.z));
      if (this.app.picker.hovered?.data !== pod.capsule) pod.setHover(d < 4.2);
      pod.update(dt, t, cam);
    }
    this.dust.update(dt);
  }

  /** Approaching pod used for the "Enter" key when nothing is pointed at. */
  nearestPod(maxD = 4.6) {
    const cam = this.app.rig.position; let best = null, bd = maxD;
    for (const pod of this.pods) { const d = Math.hypot(pod.group.position.x - cam.x, pod.group.position.z - cam.z); if (d < bd) { bd = d; best = pod; } }
    return best;
  }

  collide(p, rad) {
    const lim = R - 2.2;
    const d = Math.hypot(p.x, p.z);
    if (d > lim) { p.x *= lim / d; p.z *= lim / d; }
    for (const c of this.colliders) {
      const dx = p.x - c.x, dz = p.z - c.z, dd = Math.hypot(dx, dz), m = c.r + rad;
      if (dd < m && dd > 1e-4) { p.x = c.x + (dx / dd) * m; p.z = c.z + (dz / dd) * m; }
    }
    p.y = 1.65;
    return p;
  }

  onLeave() { this.app.picker.clear(); }

  dispose() {
    const scope = this.scope.release();
    this.pods.forEach((p) => p.dispose());
    this.panels.forEach((p) => p.dispose());
    const gpu = disposeObject(this.root);
    this.pods = []; this.panels = []; this.colliders = []; this.dust = null;
    return { ...gpu, ...scope };
  }
}
