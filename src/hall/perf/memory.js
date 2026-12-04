/**
 * RED BULL — memory monitor (budget: 300 MB for the visit).
 *
 * Three different quantities, never mixed:
 *  - JS heap: performance.memory.usedJSHeapSize (Chrome/Edge only, rounded by the browser).
 *  - GPU estimate: computed from what this app allocates — unique geometry
 *    buffers, textures (w × h × 4 bytes, +1/3 with mipmaps), render targets
 *    of the post-processing chain and the drawing buffer. It is an estimate
 *    of our own allocations, not a driver measurement.
 *  - Total tab memory is NOT available to a web page: use Chrome's task
 *    manager (Maj+Échap) or the scripted test in tests/ which reads the real
 *    process memory of the browser.
 */
export const BUDGET_MB = 300;
const MB = 1048576;

function texBytes(t) {
  const img = t.image;
  let w = t.userData?.w || img?.width || t.source?.data?.width || 0, h = t.userData?.h || img?.height || t.source?.data?.height || 0;
  if (t.isRenderTargetTexture && !w) return 0;
  if (Array.isArray(img)) return img.reduce((n, i) => n + (i?.width || 0) * (i?.height || 0) * 4, 0);
  const bpp = t.type === 1016 /* HalfFloat */ ? 8 : t.type === 1015 /* Float */ ? 16 : 4;
  return w * h * bpp * (t.generateMipmaps && t.minFilter !== 1006 ? 4 / 3 : 1);
}

function rtBytes(rt) {
  if (!rt) return 0;
  const bpp = rt.texture?.type === 1016 ? 8 : rt.texture?.type === 1015 ? 16 : 4;
  return rt.width * rt.height * bpp + (rt.depthBuffer ? rt.width * rt.height * 4 : 0);
}

export function estimateGPU(engine) {
  const geos = new Set(), texs = new Set();
  const visit = (root) => root.traverse((o) => {
    if (o.geometry) geos.add(o.geometry);
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) {
      for (const v of Object.values(m)) if (v?.isTexture) texs.add(v);
      if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u?.value?.isTexture) texs.add(u.value);
    }
  });
  visit(engine.scene); visit(engine.warp.scene);
  let geo = 0;
  for (const g of geos) {
    for (const a of Object.values(g.attributes)) geo += a.array?.byteLength || 0;
    if (g.index) geo += g.index.array.byteLength;
    if (g.isInstancedBufferGeometry) geo += 0;
  }
  // instance matrices live on the mesh, not the geometry
  engine.scene.traverse((o) => { if (o.isInstancedMesh) geo += o.instanceMatrix.array.byteLength + (o.instanceColor?.array.byteLength || 0); });
  let tex = 0; for (const t of texs) tex += texBytes(t);
  if (engine.scene.environment) tex += 256 * 256 * 6 * 8 * (4 / 3); // PMREM cube (HalfFloat), approx.
  const c = engine.composer, b = engine.bloom;
  let rts = 0;
  if (b.enabled) {
    rts += (rtBytes(c.renderTarget1) + rtBytes(c.renderTarget2)) * Math.max(1, c.renderTarget1.samples || 1);
    rts += rtBytes(b.renderTargetBright);
    for (const rt of [...(b.renderTargetsHorizontal || []), ...(b.renderTargetsVertical || [])]) rts += rtBytes(rt);
  }
  const canvas = engine.renderer.domElement;
  const aa = engine.renderer.getContext().getContextAttributes?.()?.antialias;
  const drawing = canvas.width * canvas.height * (4 + 4) * (aa ? 4 : 1);
  return { geometry: geo, textures: tex, targets: rts, drawing, total: geo + tex + rts + drawing, geometries: geos.size, textureCount: texs.size };
}

export class MemoryMonitor {
  constructor(engine) {
    this.engine = engine;
    this.peakHeap = 0; this.peakGPU = 0;
    this.samples = [];
  }
  sample(label = '') {
    const heap = performance.memory?.usedJSHeapSize ?? null;
    const gpu = estimateGPU(this.engine);
    if (heap) this.peakHeap = Math.max(this.peakHeap, heap);
    this.peakGPU = Math.max(this.peakGPU, gpu.total);
    const s = { label, t: Math.round(performance.now()), heap, gpu: gpu.total, gpuDetail: gpu, info: { ...this.engine.renderer.info.memory } };
    if (label) { this.samples.push(s); if (this.samples.length > 80) this.samples.shift(); }
    return s;
  }
  rows() {
    const s = this.sample();
    const heap = s.heap === null ? 'n/d (navigateur)' : (s.heap / MB).toFixed(1) + ' Mo';
    const sum = (s.heap || 0) + s.gpu;
    return [
      ['Mémoire JS', heap],
      ['GPU estimé', (s.gpu / MB).toFixed(1) + ' Mo'],
      ['Objets GPU', `${s.info.geometries} géom. · ${s.info.textures} tex.`],
      ['Pic JS + GPU', ((this.peakHeap + this.peakGPU) / MB).toFixed(1) + ' Mo'],
      ['Budget Red Bull', sum / MB < BUDGET_MB ? `< ${BUDGET_MB} Mo` : `> ${BUDGET_MB} Mo`, sum / MB < BUDGET_MB ? 'ok' : 'ko'],
    ];
  }
}
