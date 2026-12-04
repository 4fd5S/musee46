import * as THREE from 'three';

/**
 * Procedural exhibit models. Every model is generated from code (no external
 * assets to load or licence) and styled as a museum hologram. Real history is
 * rendered as solid luminous objects; future scenarios as orange wireframe
 * "projections", so the fact / scenario distinction is visible at a glance.
 */

export function fresnelMaterial(color, { power = 2.2, intensity = 1.4, opacity = 0.5 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uPower: { value: power }, uIntensity: { value: intensity }, uOpacity: { value: opacity }, uTime: { value: 0 } },
    vertexShader: /* glsl */`
      varying vec3 vN; varying vec3 vV; varying vec3 vW;
      void main(){
        vec4 wp = modelMatrix * vec4(position,1.0);
        vW = wp.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uPower; uniform float uIntensity; uniform float uOpacity; uniform float uTime;
      varying vec3 vN; varying vec3 vV; varying vec3 vW;
      void main(){
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), uPower);
        float scan = 0.85 + 0.15 * sin(vW.y * 40.0 - uTime * 3.0);
        gl_FragColor = vec4(uColor * uIntensity * scan, clamp(f * uOpacity + 0.04, 0.0, 1.0));
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
}

function mat(color, { future = false, emissive = 0.6, opacity = 1 } = {}) {
  if (future) {
    return new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: 0.85, toneMapped: false });
  }
  return new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: emissive, metalness: 0.2, roughness: 0.35,
    transparent: opacity < 1, opacity,
  });
}

const glow = (color, opacity = 0.9) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, toneMapped: false });

// ---------------------------------------------------------------- primitives
function helix(color, o) {
  const g = new THREE.Group();
  const turns = 2.2, n = 26, h = 1.1, r = 0.22;
  const sph = new THREE.SphereGeometry(0.035, 10, 8);
  const rung = new THREE.CylinderGeometry(0.008, 0.008, 1, 6);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), a = t * turns * Math.PI * 2, y = t * h - h / 2;
    const p1 = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    const p2 = new THREE.Vector3(Math.cos(a + Math.PI) * r, y, Math.sin(a + Math.PI) * r);
    const m1 = new THREE.Mesh(sph, mat(color, o)); m1.position.copy(p1); g.add(m1);
    const m2 = new THREE.Mesh(sph, mat(0xffffff, o)); m2.position.copy(p2); g.add(m2);
    const rm = new THREE.Mesh(rung, glow(color, 0.5)); rm.position.copy(p1).add(p2).multiplyScalar(0.5);
    rm.scale.y = p1.distanceTo(p2); rm.lookAt(p2); rm.rotateX(Math.PI / 2); g.add(rm);
  }
  return g;
}

function spikeSphere(color, o) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 2), mat(color, o)));
  const spike = new THREE.ConeGeometry(0.03, 0.14, 6);
  const knob = new THREE.SphereGeometry(0.035, 8, 6);
  const v = new THREE.Vector3();
  for (let i = 0; i < 34; i++) {
    const phi = Math.acos(1 - 2 * (i + 0.5) / 34), th = Math.PI * (1 + Math.sqrt(5)) * i;
    v.setFromSphericalCoords(0.33, phi, th);
    const s = new THREE.Mesh(spike, mat(0xff6f9c, o)); s.position.copy(v); s.lookAt(v.clone().multiplyScalar(2)); s.rotateX(Math.PI / 2); g.add(s);
    const k = new THREE.Mesh(knob, glow(0xffb3c9)); k.position.copy(v.clone().multiplyScalar(1.22)); g.add(k);
  }
  // mRNA ribbon orbiting
  const pts = []; for (let i = 0; i <= 80; i++) { const a = i / 80 * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * 0.55, Math.sin(a * 5) * 0.06, Math.sin(a) * 0.55)); }
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 160, 0.012, 6, true), glow(color)));
  return g;
}

function vials(color, o) {
  const g = new THREE.Group();
  const body = new THREE.CylinderGeometry(0.06, 0.06, 0.26, 16);
  const cap = new THREE.CylinderGeometry(0.065, 0.065, 0.06, 16);
  for (let i = 0; i < 2; i++) {
    const v = new THREE.Group();
    v.add(new THREE.Mesh(body, mat(0xdff6ff, { ...o, opacity: 0.55, emissive: 0.2 })));
    const liquid = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.16, 16), mat(color, o)); liquid.position.y = -0.04; v.add(liquid);
    const c = new THREE.Mesh(cap, mat(i ? 0xffc35a : 0x4c8dff, o)); c.position.y = 0.16; v.add(c);
    v.position.x = i ? 0.12 : -0.12; v.rotation.z = i ? -0.15 : 0.15; g.add(v);
  }
  const shield = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.012, 8, 64), glow(color)); shield.rotation.x = Math.PI / 2; g.add(shield);
  const shield2 = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.006, 8, 64), glow(color, 0.5)); shield2.rotation.x = Math.PI / 2.4; g.add(shield2);
  return g;
}

function syringe(color, o) {
  const g = new THREE.Group();
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 16), mat(0xe8f6ff, { ...o, opacity: 0.6, emissive: 0.25 }));
  barrel.rotation.z = Math.PI / 2; g.add(barrel);
  const fill = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 16), mat(color, o)); fill.rotation.z = Math.PI / 2; fill.position.x = 0.08; g.add(fill);
  const needle = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.22, 6), glow(0xffffff)); needle.rotation.z = Math.PI / 2; needle.position.x = 0.36; g.add(needle);
  const plunger = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.18, 0.18), mat(0xffffff, o)); plunger.position.x = -0.3; g.add(plunger);
  // calendar ring: 12 months, 2 lit
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.02), (i === 0 || i === 6) ? glow(color) : glow(0x4a6a88, 0.5));
    m.position.set(Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0); m.lookAt(0, 0, 0); g.add(m);
  }
  return g;
}

function globe(color, o, { ringDots = 0, cap = false } = {}) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.36, 32, 24), mat(0x0a3350, { ...o, emissive: 0.25 })));
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.365, 24, 16), new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: 0.35, toneMapped: false })));
  // pseudo-continents: random lit patches
  const patch = new THREE.SphereGeometry(0.03, 6, 4);
  const v = new THREE.Vector3();
  for (let i = 0; i < 140; i++) {
    v.randomDirection().multiplyScalar(0.37);
    if (Math.abs(v.y) > 0.32) continue;
    const m = new THREE.Mesh(patch, glow(color, 0.8)); m.position.copy(v); g.add(m);
  }
  if (cap) {
    const c = new THREE.Mesh(new THREE.SphereGeometry(0.39, 32, 16, 0, Math.PI * 2 * 0.3, 0, Math.PI), new THREE.MeshBasicMaterial({ color: 0xa7ff9a, transparent: true, opacity: 0.35, side: THREE.DoubleSide, toneMapped: false }));
    g.add(c);
  }
  if (ringDots) {
    for (let i = 0; i < ringDots; i++) {
      const a = i / ringDots * Math.PI * 2;
      const d = new THREE.Mesh(patch, glow(0xffffff, 0.9)); d.position.set(Math.cos(a) * 0.58, 0, Math.sin(a) * 0.58); d.scale.setScalar(0.5); g.add(d);
    }
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.004, 6, 120), glow(color, 0.6)); r.rotation.x = Math.PI / 2; g.add(r);
  }
  return g;
}

function network(color, o) {
  const g = new THREE.Group();
  const words = 7, nodes = [];
  const sph = new THREE.SphereGeometry(0.045, 12, 8);
  for (let row = 0; row < 2; row++) for (let i = 0; i < words; i++) {
    const p = new THREE.Vector3((i - (words - 1) / 2) * 0.16, row ? 0.32 : -0.32, 0);
    const m = new THREE.Mesh(sph, mat(row ? 0xffffff : color, o)); m.position.copy(p); g.add(m); nodes.push(p);
  }
  // attention arcs: every token attends to all others, with varying weight
  for (let i = 0; i < words; i++) for (let j = 0; j < words; j++) {
    const w = Math.exp(-Math.abs(i - j) * 0.6) * (i === 2 && j === 5 ? 3 : 1);
    if (w < 0.25) continue;
    const a = nodes[i], b = nodes[words + j];
    const mid = a.clone().add(b).multiplyScalar(0.5); mid.z += 0.18;
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(16)), new THREE.LineBasicMaterial({ color, transparent: true, opacity: Math.min(1, 0.25 * w + 0.15), toneMapped: false }));
    g.add(line);
  }
  return g;
}

function proteinFold(color, o, seed = 3) {
  let s = seed;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const pts = []; const p = new THREE.Vector3();
  for (let i = 0; i < 46; i++) {
    p.add(new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.22));
    p.clampLength(0, 0.42); pts.push(p.clone());
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 300, o.future ? 0.02 : 0.03, 8, false), mat(color, o)));
  // helices segments highlighted
  const hl = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.slice(10, 20)), 80, 0.045, 8, false);
  g.add(new THREE.Mesh(hl, mat(0xffd166, o)));
  return g;
}

function hexMirror(color, o) {
  const g = new THREE.Group();
  const hexG = new THREE.CylinderGeometry(0.1, 0.1, 0.02, 6);
  const gold = o.future ? mat(color, o) : new THREE.MeshStandardMaterial({ color: 0xffc76a, emissive: 0xb07a1a, emissiveIntensity: 0.6, metalness: 0.9, roughness: 0.25 });
  const coords = [[0, 0]];
  for (let ring = 1; ring <= 2; ring++) for (let k = 0; k < 6 * ring; k++) {
    const a = (k / (6 * ring)) * Math.PI * 2 + Math.PI / 6;
    coords.push([Math.cos(a) * ring * 0.18, Math.sin(a) * ring * 0.18]);
  }
  coords.slice(1, 19).forEach(([x, y]) => { const h = new THREE.Mesh(hexG, gold); h.rotation.x = Math.PI / 2; h.rotation.y = Math.PI / 6; h.position.set(x, y, 0); g.add(h); });
  const strut = new THREE.CylinderGeometry(0.006, 0.006, 0.6, 6);
  for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(strut, glow(0xdddddd)); const a = i / 3 * Math.PI * 2; s.position.set(Math.cos(a) * 0.15, Math.sin(a) * 0.15, 0.28); s.lookAt(0, 0, 0.6); s.rotateX(Math.PI / 2); g.add(s); }
  const sec = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 8), glow(0xffffff)); sec.position.z = 0.56; g.add(sec);
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.6), new THREE.MeshBasicMaterial({ color: 0xc8a2ff, transparent: true, opacity: 0.25, side: THREE.DoubleSide, toneMapped: false }));
  shade.position.set(0, -0.48, -0.12); shade.rotation.x = -Math.PI / 2.4; g.add(shade);
  return g;
}

function asteroid(color, o, { shield = false } = {}) {
  const g = new THREE.Group();
  const rock = (r, d) => {
    const geo = new THREE.IcosahedronGeometry(r, 3); const pa = geo.attributes.position; const v = new THREE.Vector3();
    for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i); v.multiplyScalar(1 + (Math.sin(v.x * 23) * Math.cos(v.y * 17) * Math.sin(v.z * 19)) * d); pa.setXYZ(i, v.x, v.y, v.z); }
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, o.future ? mat(color, o) : new THREE.MeshStandardMaterial({ color: 0x8a8079, roughness: 0.95, emissive: 0x221a14, emissiveIntensity: 0.4, flatShading: true }));
  };
  const didy = rock(0.26, 0.12); g.add(didy);
  const dimo = rock(0.08, 0.2); dimo.position.set(0.5, 0, 0); g.add(dimo);
  const orbit = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.003, 6, 100), glow(color, 0.6)); orbit.rotation.x = Math.PI / 2; g.add(orbit);
  const orbit2 = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.003, 6, 100), glow(0xff9a3c, 0.7)); orbit2.rotation.x = Math.PI / 2; g.add(orbit2);
  const probe = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.05), glow(0xffffff)); probe.position.set(0.75, 0.08, 0.25); g.add(probe);
  const trail = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.35, 6), glow(color, 0.8)); trail.position.set(0.88, 0.12, 0.38); trail.lookAt(0.5, 0, 0); trail.rotateX(Math.PI / 2); g.add(trail);
  g.userData.spin = dimo;
  if (shield) {
    const dome = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7, 1), new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: 0.45, toneMapped: false }));
    g.add(dome);
  }
  return g;
}

function treaty(color, o, { people = 12 } = {}) {
  const g = new THREE.Group();
  const tab = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.46, 0.03), mat(0xeaf4ff, { ...o, emissive: 0.35 })); tab.position.y = 0.1; g.add(tab);
  for (let i = 0; i < 6; i++) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.012, 0.035), glow(color)); l.position.set(0, 0.25 - i * 0.06, 0.001); g.add(l); }
  const body = new THREE.CapsuleGeometry(0.035, 0.1, 4, 8), head = new THREE.SphereGeometry(0.035, 10, 8);
  for (let i = 0; i < people; i++) {
    const a = i / people * Math.PI * 2;
    const p = new THREE.Group();
    p.add(new THREE.Mesh(body, mat(i % 3 ? color : 0xffffff, o)));
    const h = new THREE.Mesh(head, mat(0xffffff, o)); h.position.y = 0.11; p.add(h);
    p.position.set(Math.cos(a) * 0.5, -0.3, Math.sin(a) * 0.5); g.add(p);
  }
  const r = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.006, 6, 80), glow(color, 0.7)); r.rotation.x = Math.PI / 2; r.position.y = -0.38; g.add(r);
  return g;
}

function car(color, o) {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-0.42, 0); shape.lineTo(0.42, 0); shape.lineTo(0.44, 0.1); shape.quadraticCurveTo(0.3, 0.14, 0.18, 0.15);
  shape.quadraticCurveTo(0.05, 0.28, -0.12, 0.27); shape.quadraticCurveTo(-0.3, 0.25, -0.4, 0.14); shape.lineTo(-0.42, 0);
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.3, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2 }), mat(color, { ...o, emissive: 0.35 }));
  body.position.z = -0.15; g.add(body);
  const wheel = new THREE.CylinderGeometry(0.07, 0.07, 0.05, 20);
  [[-0.26, -0.17], [0.26, -0.17], [-0.26, 0.17], [0.26, 0.17]].forEach(([x, z]) => { const w = new THREE.Mesh(wheel, mat(0x1b2633, { ...o, emissive: 0.1 })); w.rotation.x = Math.PI / 2; w.position.set(x, 0, z); g.add(w); });
  // lightning bolt
  const bolt = new THREE.Shape(); bolt.moveTo(0, 0.12); bolt.lineTo(-0.05, 0); bolt.lineTo(0, 0); bolt.lineTo(-0.03, -0.12); bolt.lineTo(0.06, 0.03); bolt.lineTo(0.01, 0.03); bolt.lineTo(0.04, 0.12);
  const b = new THREE.Mesh(new THREE.ShapeGeometry(bolt), glow(0xfff36b)); b.position.set(0, 0.45, 0); b.scale.setScalar(1.4); g.add(b);
  // sales bars rising (2014→2025 trend shape, illustrative)
  g.position.y = -0.1;
  return g;
}

function city(color, o) {
  const g = new THREE.Group();
  let s = 7; const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) {
    if (x === 0 || z === 0) continue;
    const h = 0.1 + rnd() * 0.5;
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.12, h, 0.12), mat(color, o)); b.position.set(x * 0.17, h / 2 - 0.3, z * 0.17); g.add(b);
  }
  const road = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.008, 6, 64), glow(0xffffff, 0.8)); road.rotation.x = Math.PI / 2; road.position.y = -0.3; g.add(road);
  const bus = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.05), glow(0xfff36b)); bus.position.set(0.3, -0.27, 0); g.add(bus); g.userData.orbiter = bus;
  return g;
}

function waveRing(color, o) {
  const g = new THREE.Group();
  const bar = new THREE.BoxGeometry(0.025, 1, 0.025);
  const n = 48;
  g.userData.bars = [];
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2;
    const m = new THREE.Mesh(bar, mat(i % 4 ? color : 0xffffff, o));
    m.position.set(Math.cos(a) * 0.42, 0, Math.sin(a) * 0.42);
    m.scale.y = 0.1 + Math.abs(Math.sin(i * 0.7)) * 0.4;
    g.add(m); g.userData.bars.push(m);
  }
  return g;
}

function archive(color, o) {
  const g = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const d = new THREE.Mesh(new THREE.CylinderGeometry(0.3 - i * 0.02, 0.3 - i * 0.02, 0.03, 32), mat(i % 2 ? color : 0xffffff, o));
    d.position.y = -0.3 + i * 0.1; g.add(d);
  }
  g.add(waveRing(color, o));
  return g;
}

function accessibleStreet(color, o) {
  const g = new THREE.Group();
  const ramp = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.03, 0.3), mat(color, o)); ramp.rotation.z = 0.25; g.add(ramp);
  const step = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.2, 0.3), mat(color, o)); step.position.set(0.55, 0.0, 0); g.add(step);
  const sym = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.015, 8, 48), glow(0xffffff)); sym.position.set(-0.15, 0.4, 0); g.add(sym);
  g.add(treaty(color, o, { people: 8 }).children.slice(-1)[0]);
  return g;
}


// ----------------------------------------------------- models for oeuvres.json
function brainSpine(color, o) {
  const g = new THREE.Group();
  const brain = new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 16), mat(color, o)); brain.scale.set(1.15, 0.9, 1); brain.position.y = 0.42; g.add(brain);
  const vert = new THREE.CylinderGeometry(0.045, 0.045, 0.05, 12);
  for (let i = 0; i < 9; i++) { const v = new THREE.Mesh(vert, mat(0xffffff, o)); v.position.y = 0.15 - i * 0.075; v.position.x = Math.sin(i * 0.5) * 0.02; g.add(v); }
  // wireless arcs between implant (head) and spine
  for (let k = 0; k < 3; k++) {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.16 + k * 0.07, 0.006, 6, 40, Math.PI), glow(color, 0.8 - k * 0.2));
    arc.position.set(0.16, 0.12, 0); arc.rotation.z = -Math.PI / 2; g.add(arc);
  }
  const chip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.02, 0.07), glow(0xffffff)); chip.position.set(0, 0.62, 0); g.add(chip);
  // two steps: footprints
  [[-0.12, -0.5], [0.1, -0.4]].forEach(([x, z]) => { const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.08, 4, 8), glow(color, 0.7)); f.rotation.x = Math.PI / 2; f.position.set(x, -0.52, z + 0.4); g.add(f); });
  return g;
}

function bandage(color, o) {
  const g = new THREE.Group();
  const strip = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.04, 0.3), mat(0xffe6d2, { ...o, emissive: 0.25 })); g.add(strip);
  const pad = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 0.26), mat(color, o)); pad.position.y = 0.02; g.add(pad);
  g.userData.pulse = pad;
  const lichen = new THREE.Group();
  for (let i = 0; i < 14; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.03 + (i % 3) * 0.01, 8, 6), mat(0x9bd67a, o)); b.position.set(Math.cos(i) * 0.12, 0.25 + (i % 4) * 0.03, Math.sin(i * 1.7) * 0.1); lichen.add(b); }
  g.add(lichen);
  g.rotation.x = 0.5;
  return g;
}

function petri(color, o) {
  const g = new THREE.Group();
  [[-0.25, 0], [0.25, 0.05], [0, 0.35]].forEach(([x, y], i) => {
    const d = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 32, 1, true), mat(0xdff6ff, { ...o, opacity: 0.6, emissive: 0.2 }));
    d.position.set(x, y, 0); d.rotation.x = 0.6; g.add(d);
    for (let k = 0; k < 6; k++) { const c = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), glow(i === 2 ? 0xffffff : color)); c.position.set(x + Math.cos(k * 2.1) * 0.1, y + 0.02, Math.sin(k * 2.1) * 0.1); g.add(c); }
  });
  // world network: many labs
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.004, 6, 100), glow(color, 0.6)); ring.rotation.x = Math.PI / 2; ring.position.y = -0.2; g.add(ring);
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; const n = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 4), glow(0xffffff)); n.position.set(Math.cos(a) * 0.55, -0.2, Math.sin(a) * 0.55); g.add(n); }
  return g;
}

function blackHoles(color, o) {
  const g = new THREE.Group();
  const bh = (x) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.11, 24, 16), new THREE.MeshBasicMaterial({ color: 0x000000 })); m.position.x = x; const halo = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.015, 8, 48), glow(0xffd9a0)); halo.position.x = x; halo.rotation.x = Math.PI / 2.2; g.add(m, halo); return m; };
  bh(-0.16); bh(0.16);
  g.userData.ripples = [];
  for (let i = 0; i < 5; i++) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.3 + i * 0.12, 0.005, 6, 96), glow(color, 0.8 - i * 0.13));
    r.rotation.x = Math.PI / 2; g.add(r); g.userData.ripples.push(r);
  }
  return g;
}

function moonLoop(color, o) {
  const g = new THREE.Group();
  const moon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 32, 24), new THREE.MeshStandardMaterial({ color: 0xc9c9cf, roughness: 0.9, emissive: 0x2a2a30, emissiveIntensity: 0.6 }));
  moon.position.x = 0.35; g.add(moon);
  const earth = new THREE.Mesh(new THREE.SphereGeometry(0.12, 24, 16), mat(0x2f7dff, o)); earth.position.x = -0.5; g.add(earth);
  const pts = [];
  for (let i = 0; i <= 120; i++) { const t = i / 120 * Math.PI * 2; pts.push(new THREE.Vector3(Math.sin(t) * 0.5 - 0.05 + (Math.sin(t) > 0 ? 0.12 : 0), Math.sin(2 * t) * 0.16, 0)); }
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 200, 0.006, 6, true), glow(color)));
  const orion = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.06, 12), glow(0xffffff)); g.add(orion); g.userData.path = { curve: new THREE.CatmullRomCurve3(pts, true), obj: orion };
  return g;
}

function debrisSweep(color, o) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.24, 32, 24), mat(0x2f7dff, { ...o, emissive: 0.3 })));
  const orbit = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.003, 6, 100), glow(color, 0.6)); orbit.rotation.x = Math.PI / 2.4; g.add(orbit);
  for (let i = 0; i < 30; i++) { const a = Math.random() * Math.PI * 2, r = 0.42 + Math.random() * 0.14; const d = new THREE.Mesh(new THREE.TetrahedronGeometry(0.015 + Math.random() * 0.015), glow(0xbbbbbb, 0.9)); d.position.set(Math.cos(a) * r, (Math.random() - 0.5) * 0.12, Math.sin(a) * r); g.add(d); }
  const tug = new THREE.Group(); tug.add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.03), glow(0xffffff)));
  const net = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), new THREE.MeshBasicMaterial({ color, wireframe: true })); net.position.x = 0.06; tug.add(net);
  g.add(tug); g.userData.orbiterR = { obj: tug, r: 0.5, y: 0.05 };
  return g;
}

function lunarGreenhouse(color, o) {
  const g = new THREE.Group();
  const ground = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.55, 0.06, 32), new THREE.MeshStandardMaterial({ color: 0x9a9aa2, roughness: 1 })); ground.position.y = -0.3; g.add(ground);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: 0.7 })); dome.position.y = -0.27; g.add(dome);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, r = 0.08 + (i % 3) * 0.09;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.18, 5), glow(0x7dff8a)); stem.position.set(Math.cos(a) * r, -0.18, Math.sin(a) * r); g.add(stem);
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), glow(0x9bff7a)); leaf.scale.set(1.4, 0.5, 0.8); leaf.position.set(stem.position.x, -0.08, stem.position.z); g.add(leaf);
  }
  return g;
}

function solarPlane(color, o) {
  const g = new THREE.Group();
  const wing = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.015, 0.14), mat(0x1d3d7a, { ...o, emissive: 0.3 })); g.add(wing);
  for (let i = 0; i < 12; i++) { const cell = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 0.1), glow(0x4fa8ff, 0.8)); cell.rotation.x = -Math.PI / 2; cell.position.set(-0.55 + i * 0.1, 0.009, 0); g.add(cell); }
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.012, 0.5, 8), mat(0xffffff, o)); body.rotation.x = Math.PI / 2; body.position.z = 0.1; g.add(body);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.012, 0.06), mat(0xffffff, o)); tail.position.z = 0.34; g.add(tail);
  [-0.35, -0.12, 0.12, 0.35].forEach((x) => { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.005, 12), glow(0xffffff, 0.5)); p.rotation.x = Math.PI / 2; p.position.set(x, 0, -0.1); g.add(p); });
  const sun = new THREE.Mesh(new THREE.SphereGeometry(0.1, 20, 14), glow(0xffd36b)); sun.position.set(0.35, 0.42, -0.2); g.add(sun);
  g.rotation.z = 0.12; g.rotation.x = 0.35;
  return g;
}

function bottleEnzyme(color, o) {
  const g = new THREE.Group();
  const prof = [[0, -0.35], [0.14, -0.35], [0.15, -0.3], [0.15, 0.1], [0.07, 0.2], [0.05, 0.3], [0.05, 0.34], [0, 0.34]].map(([x, y]) => new THREE.Vector2(x, y));
  const bottle = new THREE.Mesh(new THREE.LatheGeometry(prof, 32), mat(0xbfe8ff, { ...o, opacity: 0.45, emissive: 0.15 })); g.add(bottle);
  const enz = proteinFold(color, o, 17); enz.scale.setScalar(0.45); enz.position.set(0.24, -0.05, 0.08); g.add(enz);
  for (let i = 0; i < 10; i++) { const f = new THREE.Mesh(new THREE.TetrahedronGeometry(0.02), glow(0xbfe8ff, 0.8)); f.position.set(0.18 + Math.random() * 0.2, -0.2 + Math.random() * 0.3, Math.random() * 0.2); g.add(f); }
  return g;
}

function coral(color, o) {
  const g = new THREE.Group();
  let s = 5; const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const branch = (p, dir, len, depth) => {
    const end = p.clone().addScaledVector(dir, len);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.012 * depth, 0.016 * depth, len, 6), mat(depth > 2 ? 0xff9a8a : color, o));
    m.position.copy(p).add(end).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); g.add(m);
    if (depth > 1) for (let k = 0; k < 2; k++) branch(end, dir.clone().add(new THREE.Vector3(rnd() - 0.5, 0.3, rnd() - 0.5)).normalize(), len * 0.72, depth - 1);
    else { const tip = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 4), glow(0xffffff)); tip.position.copy(end); g.add(tip); }
  };
  [-0.18, 0.05, 0.2].forEach((x, i) => branch(new THREE.Vector3(x, -0.4, (i - 1) * 0.08), new THREE.Vector3(0, 1, 0), 0.22, 4));
  const fish = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.09, 8), glow(0xffd36b)); fish.rotation.z = Math.PI / 2; g.add(fish); g.userData.orbiterR = { obj: fish, r: 0.38, y: 0.15 };
  return g;
}

function oasisCity(color, o) {
  const g = city(color, o);
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2;
    const tr = new THREE.Group();
    tr.add(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.1, 5), glow(0xc9a46b)));
    const c = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), glow(0x9bd67a)); c.position.y = 0.07; tr.add(c);
    tr.position.set(Math.cos(a) * 0.42, -0.25, Math.sin(a) * 0.42); g.add(tr);
  }
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.4), new THREE.MeshBasicMaterial({ color: 0xffe8c0, transparent: true, opacity: 0.35, side: THREE.DoubleSide })); shade.rotation.x = -Math.PI / 2.2; shade.position.y = 0.25; g.add(shade);
  return g;
}

function piBoard(color, o) {
  const g = new THREE.Group();
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.03, 0.46), mat(0x1f8a4c, { ...o, emissive: 0.35 })); g.add(board);
  const soc = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.16), mat(0x222831, { ...o, emissive: 0.1 })); soc.position.set(-0.05, 0.03, 0); g.add(soc);
  const logo = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.005, 0.06), glow(color)); logo.position.set(-0.05, 0.05, 0); g.add(logo);
  [[0.25, 0.08], [0.25, -0.08]].forEach(([x, z]) => { const u = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.12), mat(0xcfd6de, { ...o, emissive: 0.2 })); u.position.set(x, 0.06, z); g.add(u); });
  for (let i = 0; i < 20; i++) { const pin = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.05, 0.012), glow(0xffd36b)); pin.position.set(-0.3 + (i % 10) * 0.025 + 0.06, 0.04, -0.2 + Math.floor(i / 10) * 0.025); g.add(pin); }
  g.rotation.x = 0.55;
  return g;
}

function padlock(color, o) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.14), mat(color, { ...o, emissive: 0.45 })); body.position.y = -0.12; g.add(body);
  const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.035, 12, 32, Math.PI), mat(0xdfe6ee, o)); shackle.position.y = 0.05; g.add(shackle);
  [-0.14, 0.14].forEach((x) => { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.08, 12), mat(0xdfe6ee, o)); leg.position.set(x, 0.02, 0); g.add(leg); });
  const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.15, 12), glow(0x02060c)); hole.rotation.x = Math.PI / 2; hole.position.y = -0.1; g.add(hole);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.62, 0.01), new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: 0.35 })); frame.position.z = -0.15; g.add(frame);
  return g;
}

function voices(color, o) {
  const g = waveRing(color, o);
  const phone = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.3, 0.02), mat(0x1b2633, { ...o, emissive: 0.2 })); g.add(phone);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.25), glow(color, 0.8)); screen.position.z = 0.011; g.add(screen);
  return g;
}

function shieldFrames(color, o) {
  const g = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.3), new THREE.MeshBasicMaterial({ color: i === 3 ? 0xff6f7d : color, transparent: true, opacity: 0.25 + i * 0.12, side: THREE.DoubleSide, toneMapped: false }));
    f.position.set(-0.15 + i * 0.1, 0.05 - i * 0.02, -0.15 + i * 0.1); g.add(f);
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(0.42, 0.3)), new THREE.LineBasicMaterial({ color: 0xffffff })); edge.position.copy(f.position); g.add(edge);
  }
  const sh = new THREE.Shape(); sh.moveTo(0, 0.22); sh.quadraticCurveTo(0.18, 0.2, 0.18, 0.08); sh.quadraticCurveTo(0.16, -0.12, 0, -0.22); sh.quadraticCurveTo(-0.16, -0.12, -0.18, 0.08); sh.quadraticCurveTo(-0.18, 0.2, 0, 0.22);
  const shield = new THREE.Mesh(new THREE.ShapeGeometry(sh), new THREE.MeshBasicMaterial({ color, wireframe: !!o.future, side: THREE.DoubleSide, toneMapped: false })); shield.position.set(0.3, -0.05, 0.25); g.add(shield);
  return g;
}

function openMap(color, o) {
  const g = new THREE.Group();
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.6, 1, 1), new THREE.MeshBasicMaterial({ color: 0x0b2236, side: THREE.DoubleSide })); sheet.rotation.x = -Math.PI / 2.6; g.add(sheet);
  let s = 3; const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const roads = [];
  for (let i = 0; i < 14; i++) { const a = new THREE.Vector3(rnd() - 0.5, 0, rnd() - 0.5).multiply(new THREE.Vector3(0.85, 0, 0.55)); const b = a.clone().add(new THREE.Vector3((rnd() - 0.5) * 0.4, 0, (rnd() - 0.5) * 0.3)); roads.push(a, b); }
  const lines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(roads), new THREE.LineBasicMaterial({ color, toneMapped: false })); lines.rotation.x = -Math.PI / 2.6 + Math.PI / 2; lines.rotation.x = 0; lines.position.y = 0.002;
  const holder = new THREE.Group(); holder.rotation.x = -Math.PI / 2.6 + Math.PI / 2; holder.add(lines); g.add(holder);
  for (let i = 0; i < 6; i++) { const pin = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.08, 8), glow(i % 2 ? 0xffffff : 0xff6f7d)); pin.rotation.x = Math.PI; pin.position.set((rnd() - 0.5) * 0.7, 0.05 + rnd() * 0.08, (rnd() - 0.5) * 0.3); g.add(pin); }
  return g;
}

function brailleBook(color, o) {
  const g = new THREE.Group();
  [-1, 1].forEach((side) => {
    const page = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.015, 0.48), mat(0xfff3dc, { ...o, emissive: 0.3 })); page.position.x = side * 0.19; page.rotation.z = side * -0.18; g.add(page);
    for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) if ((r * 7 + c * 3 + (side > 0 ? 1 : 0)) % 3) {
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 4), glow(color)); dot.position.set(side * (0.08 + c * 0.04), 0.02 + side * -0.018 * (0.08 + c * 0.04) / 0.19 * 0.9 + 0.01, -0.18 + r * 0.07); g.add(dot);
    }
  });
  g.rotation.x = 0.5;
  return g;
}

function fourRings(color, o) {
  const g = new THREE.Group();
  const cols = [color, 0xffffff, 0xff6f7d, 0x8fb4ff];
  for (let i = 0; i < 4; i++) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.02, 10, 48), mat(cols[i], o));
    const a = i / 4 * Math.PI * 2; r.position.set(Math.cos(a) * 0.14, Math.sin(a) * 0.14, 0); r.rotation.y = i * 0.4; g.add(r);
  }
  const table = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.012, 8, 64), glow(color, 0.6)); table.rotation.x = Math.PI / 2; table.position.y = -0.35; g.add(table);
  return g;
}

function repairTools(color, o) {
  const g = new THREE.Group();
  const gear = new THREE.Group();
  gear.add(new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.05, 8, 24), mat(color, o)));
  for (let i = 0; i < 10; i++) { const t = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 0.06), mat(color, o)); const a = i / 10 * Math.PI * 2; t.position.set(Math.cos(a) * 0.23, Math.sin(a) * 0.23, 0); t.rotation.z = a; gear.add(t); }
  g.add(gear); g.userData.gear = gear;
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.55, 0.03), mat(0xdfe6ee, o)); handle.position.set(0.25, -0.15, 0.1); handle.rotation.z = 0.6; g.add(handle);
  const jaw = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.025, 8, 16, Math.PI * 1.4), mat(0xdfe6ee, o)); jaw.position.set(0.41, 0.07, 0.1); jaw.rotation.z = 0.6 + Math.PI * 0.3; g.add(jaw);
  return g;
}

function chairs(color, o) {
  const g = new THREE.Group();
  const chair = (c, wire) => {
    const ch = new THREE.Group();
    const m = wire ? new THREE.MeshBasicMaterial({ color: c, wireframe: true, toneMapped: false }) : mat(c, o);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.015, 0.1), m); seat.position.y = 0.08; ch.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.015), m); back.position.set(0, 0.14, -0.045); ch.add(back);
    [[-0.04, -0.04], [0.04, -0.04], [-0.04, 0.04], [0.04, 0.04]].forEach(([x, z]) => { const l = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.08, 0.01), m); l.position.set(x, 0.04, z); ch.add(l); });
    return ch;
  };
  const n = 11;
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2;
    const empty = i === 0;
    const ch = chair(empty ? 0xffffff : color, false);
    ch.position.set(Math.cos(a) * 0.45, -0.35, Math.sin(a) * 0.45); ch.rotation.y = -a - Math.PI / 2;
    if (empty) { ch.scale.setScalar(1.35); const halo = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.006, 6, 40), glow(0xffffff)); halo.rotation.x = Math.PI / 2; halo.position.y = 0.32; ch.add(halo); }
    g.add(ch);
  }
  return g;
}

function planetIcon(color) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.36, 32, 24), mat(color, { emissive: 0.5 })));
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.68, 64), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.6, toneMapped: false }));
  ring.rotation.x = 1.2; g.add(ring);
  return g;
}
function leafIcon(color) {
  const g = new THREE.Group();
  const sh = new THREE.Shape(); sh.moveTo(0, -0.45); sh.quadraticCurveTo(0.42, -0.1, 0, 0.5); sh.quadraticCurveTo(-0.42, -0.1, 0, -0.45);
  g.add(new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2 }), mat(color, { emissive: 0.5 })));
  const vein = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.85, 0.07), glow(0xffffff, 0.8)); vein.position.z = 0.02; g.add(vein);
  return g;
}
function chipIcon(color) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.06), mat(0x0d2234, { emissive: 0.2 })));
  const core = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.26, 0.08), glow(color)); g.add(core);
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) {
    const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.14, 0.02), glow(color, 0.8)); p1.position.set(-0.19 + i * 0.076, s * 0.32, 0); g.add(p1);
    const p2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.02), glow(color, 0.8)); p2.position.set(s * 0.32, -0.19 + i * 0.076, 0); g.add(p2);
  }
  return g;
}

// -------------------------------------------------- mapping exhibit → model
const BY_ID = {
  // santé
  'arn-messager': (c, o) => spikeSphere(c, o),
  'ciseaux-crispr': (c, o) => helix(c, o),
  'pont-numerique': (c, o) => brainSpine(c, o),
  'pansement-lichen': (c, o) => bandage(c, o),
  'atlas-antibiotiques': (c, o) => petri(c, o),
  // espace
  'ondes-gravitationnelles': (c, o) => blackHoles(c, o),
  'telescope-webb': (c, o) => hexMirror(c, o),
  'artemis-2': (c, o) => moonLoop(c, o),
  'balayeurs-orbite': (c, o) => debrisSweep(c, o),
  'serre-lunaire': (c, o) => lunarGreenhouse(c, o),
  // climat
  'accord-paris': (c, o) => globe(c, o, { ringDots: 195 }),
  'solar-impulse': (c, o) => solarPlane(c, o),
  'enzyme-plastique': (c, o) => bottleEnzyme(c, o),
  'jardins-de-corail': (c, o) => coral(c, o),
  'villes-oasis': (c, o) => oasisCity(c, o),
  // numérique
  'raspberry-pi': (c, o) => piBoard(c, o),
  'lets-encrypt': (c, o) => padlock(c, o),
  'alphafold': (c, o) => proteinFold(c, o, 3),
  'bibliotheque-langues': (c, o) => voices(c, o),
  'bouclier-citoyen': (c, o) => shieldFrames(c, o),
  // société
  'cartes-haiti': (c, o) => openMap(c, o),
  'traite-marrakech': (c, o) => brailleBook(c, o),
  'quartet-tunisien': (c, o) => fourRings(c, o),
  'ateliers-reparation': (c, o) => repairTools(c, o),
  'assemblees-futur': (c, o) => chairs(c, o),
};

const BY_ICON = {
  helix: (c) => helix(c, {}),
  planet: (c) => planetIcon(c),
  leaf: (c) => leafIcon(c),
  chip: (c) => chipIcon(c),
  circle: (c) => chairs(c, {}),
  network: (c) => network(c, {}),
  globe: (c) => globe(c, {}),
};

/** Small procedural penguin for Pingu's corner (Pingu's own art is the game's SVG). */
export function buildPenguin() {
  const g = new THREE.Group();
  const black = new THREE.MeshStandardMaterial({ color: 0x1b1f2a, roughness: 0.6 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.7 });
  const orange = new THREE.MeshStandardMaterial({ color: 0xf5a623, roughness: 0.5, emissive: 0x6a3a00, emissiveIntensity: 0.3 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 28, 20), black); body.scale.set(1, 1.25, 0.95); body.position.y = 0.55; g.add(body);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.33, 24, 18), white); belly.scale.set(0.95, 1.2, 0.6); belly.position.set(0, 0.5, 0.2); g.add(belly);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 24, 18), black); head.position.y = 1.08; g.add(head);
  [-0.1, 0.1].forEach((x) => {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), white); e.position.set(x, 1.12, 0.21); g.add(e);
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), new THREE.MeshBasicMaterial({ color: 0x111111 })); p.position.set(x, 1.12, 0.26); g.add(p);
  });
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.14, 12), orange); beak.rotation.x = Math.PI / 2; beak.position.set(0, 1.03, 0.3); g.add(beak);
  const wings = [-1, 1].map((s) => { const w = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), black); w.scale.set(0.35, 1.3, 0.8); w.position.set(s * 0.42, 0.6, 0); g.add(w); return w; });
  [-0.14, 0.14].forEach((x) => { const f = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), orange); f.scale.set(1, 0.3, 1.5); f.position.set(x, 0.04, 0.1); g.add(f); });
  g.userData.wings = wings;
  return g;
}

export function buildExhibitModel(exhibit, color, futureColor) {
  const o = { future: exhibit.isFuture };
  const c = exhibit.isFuture ? futureColor : color;
  const make = BY_ID[exhibit.id] || ((cc, oo) => globe(cc, oo)); // unknown id: neutral globe, never a random object
  return make(c, o);
}

export function buildCapsuleIcon(icon, color) {
  return (BY_ICON[icon] || BY_ICON.globe)(color);
}

/** Small per-frame animation hooks for models that have moving parts. */
export function animateModel(model, t) {
  model.traverse((o) => {
    if (o.userData.bars) o.userData.bars.forEach((b, i) => { b.scale.y = 0.12 + Math.abs(Math.sin(t * 2 + i * 0.6)) * 0.45; });
    if (o.userData.orbiter) { const a = t * 0.8; o.userData.orbiter.position.set(Math.cos(a) * 0.3, -0.27, Math.sin(a) * 0.3); o.userData.orbiter.rotation.y = -a; }
    if (o.userData.spin) { const a = t * 0.6; o.userData.spin.position.set(Math.cos(a) * 0.48, 0, Math.sin(a) * 0.48); }
    if (o.userData.ripples) o.userData.ripples.forEach((r, i) => { const k = ((t * 0.5 + i / 5) % 1); r.scale.setScalar(0.6 + k * 1.4); r.material.opacity = 1 - k; });
    if (o.userData.path) { const p = o.userData.path.curve.getPointAt((t * 0.08) % 1); o.userData.path.obj.position.copy(p); }
    if (o.userData.orbiterR) { const q = o.userData.orbiterR, a = t * 0.7; q.obj.position.set(Math.cos(a) * q.r, q.y, Math.sin(a) * q.r); q.obj.rotation.y = -a; }
    if (o.userData.gear) o.userData.gear.rotation.z = t * 0.5;
    if (o.userData.pulse) o.userData.pulse.material.emissiveIntensity = 0.4 + Math.abs(Math.sin(t * 1.5)) * 0.8;
  });
}
