import * as THREE from 'three';
import { fresnelMaterial, buildCapsuleIcon } from './models.js';
import { HoloPanel } from '../ui/holoPanel.js';
import { Burst } from '../effects/particles.js';
import { tween, ease } from '../utils/tween.js';
import { disposeObject } from '../utils/dispose.js';

/**
 * A capsule of the hall = one room of salles.json. Each has its own glass
 * shape (pod, orb, seed, crystal, open arch), emblem, colour and light.
 * Hover/approach → highlight + preview. Activate → it opens into a portal.
 */

function glassGeometry(shape) {
  switch (shape) {
    case 'orb': return new THREE.SphereGeometry(1.2, 40, 28);
    case 'seed': {
      const pts = [];
      for (let i = 0; i <= 24; i++) {
        const t = i / 24, y = t * 3.1 - 1.45;
        const r = Math.sin(Math.PI * Math.pow(t, 0.8)) * (1.15 - t * 0.35) + 0.02;
        pts.push(new THREE.Vector2(r, y));
      }
      return new THREE.LatheGeometry(pts, 40);
    }
    case 'crystal': {
      const g = new THREE.CylinderGeometry(1.0, 1.0, 2.4, 6, 1, true);
      return g;
    }
    case 'arch': return new THREE.TorusGeometry(1.35, 0.16, 16, 64);
    default: return new THREE.CapsuleGeometry(0.85, 1.4, 10, 32);
  }
}

export class CapsulePod {
  constructor(room, { reducedMotion = false } = {}) {
    this.capsule = room;
    this.room = room;
    this.color = new THREE.Color(room.style.color);
    this.group = new THREE.Group();
    this.hover = 0; this.hoverTarget = 0;
    this.activation = 0;
    this.reducedMotion = reducedMotion;
    this.bursts = [];
    this._build();
  }

  _build() {
    const g = this.group, col = this.room.style.color, shape = this.room.style.shape;
    const stepMat = new THREE.MeshStandardMaterial({ color: 0x0b1424, metalness: 0.75, roughness: 0.28 });
    const steps = shape === 'crystal' ? 6 : 48; // the crystal stands on hexagonal steps
    [[1.9, 0.18, 0], [1.55, 0.18, 0.18], [1.2, 0.18, 0.36]].forEach(([r, h, y]) => {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.06, h, steps), stepMat);
      st.position.y = y + h / 2; g.add(st);
      const edge = new THREE.Mesh(new THREE.TorusGeometry(r + 0.01, 0.012, 6, steps === 6 ? 6 : 96), new THREE.MeshBasicMaterial({ color: col, toneMapped: false }));
      edge.rotation.x = Math.PI / 2; if (steps === 6) edge.rotation.z = Math.PI / 6;
      edge.position.y = y + h; g.add(edge);
    });

    this.glassMat = fresnelMaterial(col, { opacity: 0.75, intensity: 1.3 });
    this.glass = new THREE.Mesh(glassGeometry(shape), this.glassMat);
    this.glassBaseY = shape === 'seed' ? 2.0 : shape === 'arch' ? 2.15 : 2.09;
    this.glass.position.y = this.glassBaseY;
    g.add(this.glass);
    if (shape === 'crystal') {
      const cap = new THREE.Mesh(new THREE.ConeGeometry(1.0, 0.8, 6, 1, true), this.glassMat);
      cap.position.y = 1.6; this.glass.add(cap);
      const bot = new THREE.Mesh(new THREE.ConeGeometry(1.0, 0.5, 6, 1, true), this.glassMat);
      bot.rotation.x = Math.PI; bot.position.y = -1.45; this.glass.add(bot);
    }
    if (shape === 'orb') {
      const belt = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.02, 8, 120), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, transparent: true, opacity: 0.7 }));
      belt.rotation.x = Math.PI / 2.3; this.glass.add(belt);
    }

    this.beamMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.75, 7.5, 32, 1, true), this.beamMat);
    this.beam.position.y = 0.54 + 3.75; g.add(this.beam);

    this.icon = buildCapsuleIcon(this.room.style.icon, col);
    this.icon.position.y = 2.1; this.icon.scale.setScalar(shape === 'arch' ? 0.9 : 1.1); g.add(this.icon);

    this.rings = [0, 1].map((i) => {
      const r = new THREE.Mesh(new THREE.TorusGeometry(1.5 + i * 0.2, 0.01, 8, 120), new THREE.MeshBasicMaterial({ color: i ? 0xffffff : col, transparent: true, opacity: 0.7, toneMapped: false }));
      r.position.y = 2.1; r.rotation.x = Math.PI / 2 + (i - 0.5) * 0.5; g.add(r); return r;
    });
    this.light = new THREE.PointLight(col, 14, 9, 2); this.light.position.y = 2.2; g.add(this.light);

    const room = this.room;
    this.label = new HoloPanel({ width: 2.6, height: 0.9, px: 512, color: col });
    this.label.drawLabel({ kicker: `Salle ${room.n}${room.tagline ? ' · ' + room.tagline : ''}`, title: room.name, sub: `${room.realCount} souvenirs réels · ${room.futureCount} imaginés` });
    this.label.freeze(); this.label.mesh.position.y = 4.7; g.add(this.label.mesh);

    this.preview = null; // built on demand (Red Bull): see _ensurePreview()

    this.hit = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.9, 4.6, 12), new THREE.MeshBasicMaterial({ visible: false }));
    this.hit.position.y = 2.3; g.add(this.hit);
  }

  _ensurePreview() {
    if (this.preview) return;
    const room = this.room;
    const yr = room.yearRange ? `${room.yearRange[0]} → ${room.yearRange[1]}` : '';
    this.preview = new HoloPanel({ width: 2.4, height: 1.7, px: 512, color: room.style.color });
    this.preview.drawBoard({
      kicker: `Aperçu · ${room.exhibits.length} souvenirs · ${yr}`,
      title: room.intro,
      paragraphs: [
        { h: 'Dans cette salle', t: room.exhibits.map((e) => `${e.annee} · ${e.titre}${e.isFuture ? ' (imaginé)' : ''}`).join('\n') },
        { t: 'Cliquez ou appuyez sur Entrée pour entrer.' },
      ],
    });
    this.preview.freeze();
    this.preview.material.opacity = 0;
    this.group.add(this.preview.mesh);
  }

  _dropPreview() {
    if (!this.preview) return;
    this.preview.mesh.removeFromParent();
    this.preview.dispose();
    this.preview = null;
  }

  update(dt, t, camPos) {
    this.hover += (this.hoverTarget - this.hover) * (1 - Math.exp(-8 * dt));
    const h = this.hover, a = this.activation;
    const spin = this.reducedMotion ? 0.2 : 1;
    this.icon.rotation.y += dt * (0.45 + h * 1.1 + a * 6) * spin;
    this.icon.position.y = 2.1 + Math.sin(t * 1.3 + +this.room.n) * 0.07 * spin + a * 0.6;
    this.rings.forEach((r, i) => {
      r.rotation.z += dt * (0.25 + i * 0.15 + h * 0.8 + a * 8) * (i % 2 ? -1 : 1) * spin;
      r.scale.setScalar(1 + h * 0.06 + a * (0.6 + i * 0.3));
    });
    if (this.room.style.shape === 'arch') this.glass.rotation.y += dt * 0.25 * spin;
    if (this.room.style.shape === 'crystal') this.glass.rotation.y += dt * 0.12 * spin;
    this.glassMat.uniforms.uTime.value = t;
    this.glassMat.uniforms.uIntensity.value = 1.2 + h * 1.1 + a * 3;
    this.beamMat.opacity = 0.12 + h * 0.16 + a * 0.6;
    this.beam.scale.set(1 + a * 0.8, 1, 1 + a * 0.8);
    this.light.intensity = 14 + h * 16 + a * 80;
    this.glass.position.y = this.glassBaseY + a * 2.2;

    const look = (m) => { const wp = m.getWorldPosition(new THREE.Vector3()); m.rotation.y = Math.atan2(camPos.x - wp.x, camPos.z - wp.z) - this.group.rotation.y; };
    look(this.label.mesh);
    if (this.hoverTarget > 0) this._ensurePreview();
    if (this.preview && h > 0.01) {
      const toCam = new THREE.Vector3(camPos.x - this.group.position.x, 0, camPos.z - this.group.position.z).normalize();
      const right = new THREE.Vector3(toCam.z, 0, -toCam.x);
      const inv = new THREE.Quaternion().copy(this.group.quaternion).invert();
      const p = new THREE.Vector3(right.x * 2.6 + toCam.x * 0.6, 0, right.z * 2.6 + toCam.z * 0.6).applyQuaternion(inv);
      this.preview.mesh.position.set(p.x, 2.5, p.z);
      look(this.preview.mesh);
    }
    if (this.preview) {
      this.preview.mesh.visible = h > 0.02;
      this.preview.material.opacity = Math.min(1, h * 1.2);
      this.preview.mesh.scale.setScalar(0.85 + h * 0.15);
      if (this.hoverTarget === 0 && h < 0.01) this._dropPreview();
    }
    this.bursts = this.bursts.filter((b) => { const alive = b.update(dt); if (!alive) disposeObject(b.points); return alive; });
  }

  setHover(v) { this.hoverTarget = v ? 1 : 0; }

  activate(duration = 1.4, owner) {
    this.hoverTarget = 0;
    const b = new Burst({ count: 450, color: this.room.style.accent, origin: new THREE.Vector3(0, 2.1, 0), speed: 3, life: 2, size: 0.06 });
    this.group.add(b.points); this.bursts.push(b);
    return tween({ duration, easing: ease.inOutCubic, owner, onUpdate: (k) => { this.activation = k; } });
  }

  reset() { this.activation = 0; }

  dispose() { this.label.dispose(); this._dropPreview(); return disposeObject(this.group); }
}
