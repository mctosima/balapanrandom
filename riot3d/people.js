// People: photographed avatars (Microsoft Rocketbox, MIT) moved by real motion capture (CMU).
// All avatars share one skeleton, so any recorded move fits any person. See CREDITS.txt.
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

const BALD = ['m17', 'b06', 'w01'];                           // hair is part of the head for these
const part = m => /^(badan|kepala|rambut)/.exec(m.name)?.[1];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), smooth = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const vr = Math.random, gltf = new GLTFLoader(), tex = new T.TextureLoader();
export const MEN = ['m10', 'b06', 'm17', 'm07', 'b02', 'm09', 'w01'], WOMEN = ['f06', 's02', 'f08', 'f05', 'f03', 'f12'], IDS = [...MEN, ...WOMEN];
// shirts that are nearly black in the photos get a dye, so people can be told apart from the stands
export const DYE = { m09: '#c9601d', s02: '#e4e1d8', f12: '#5c7a34' };
export const TINTS = ['#c3271e', '#1c58b0', '#e0a91c', '#1f7a42', '#e9e6de', '#23272e', '#6d3491', '#d9661a', '#1b93a3', '#cf4d86', '#7b2030', '#7c9a3a'];
const M = {};                                                // motion library
export const clips = M;
let NB = 0, STR = 0, data = null;

export async function loadMoves(base) {
  const [j, b] = await Promise.all([fetch(base + 'gerak.json').then(r => r.json()), fetch(base + 'gerak.bin').then(r => r.arrayBuffer())]);
  NB = j.bones.length; STR = NB * 4 + 3; const raw = new Int16Array(b); data = new Float32Array(raw.length);
  for (let i = 0; i < raw.length; i += STR) { for (let k = 0; k < NB * 4; k++) data[i + k] = raw[i + k] / 32767; for (let k = NB * 4; k < STR; k++) data[i + k] = raw[i + k] / 10000; }
  // neighbouring keys on the same side of the quaternion sphere, so they can be blended linearly
  for (const k in j.clips) { const c = j.clips[k]; for (let f = 1; f < c.n; f++) for (let q = 0; q < NB; q++) { const a = (c.at + f - 1) * STR + q * 4, z = a + STR; if (data[a] * data[z] + data[a + 1] * data[z + 1] + data[a + 2] * data[z + 2] + data[a + 3] * data[z + 3] < 0) for (let i = 0; i < 4; i++) data[z + i] *= -1; } c.dur = (c.n - 1) / j.fps; c.fps = j.fps; M[k] = c; }
  loadMoves.bones = j.bones; loadMoves.hip = j.orang;
}
/* pose at time t into out: NB quaternions, then the hip position */
function sample(c, t, out) {
  const f = clamp(t * c.fps, 0, c.n - 1.0001), i = f | 0, u = f - i, a = (c.at + i) * STR, b = a + STR;
  for (let k = 0; k < STR; k++) out[k] = data[a + k] + (data[b + k] - data[a + k]) * u;
}
function blend(from, to, u, out) {                            // u: 0 = from, 1 = to
  for (let q = 0; q < NB * 4; q += 4) {
    const s = from[q] * to[q] + from[q + 1] * to[q + 1] + from[q + 2] * to[q + 2] + from[q + 3] * to[q + 3] < 0 ? -(1 - u) : 1 - u; let l = 0;
    for (let k = 0; k < 4; k++) { const v = from[q + k] * s + to[q + k] * u; out[q + k] = v; l += v * v; }
    l = 1 / Math.sqrt(l || 1); for (let k = 0; k < 4; k++) out[q + k] *= l;
  }
  for (let k = NB * 4; k < STR; k++) out[k] = from[k] * (1 - u) + to[k] * u;
}

/* ================= avatars ================= */
const kits = {}, cache = {};
const load = (u, srgb) => tex.loadAsync(u).then(t => { t.flipY = false; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace; return t; });
/* dark hair painted on the head must not catch the glassy edge highlight that skin gets */
const HAIR = `#include <lights_physical_fragment>
  { float hk=smoothstep(.015,.09,dot(diffuseColor.rgb,vec3(.3,.59,.11))); material.specularF90*=mix(.06,.7,hk); material.specularColor*=mix(.35,1.,hk); }`;
const matteHair = s => { s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', HAIR); };
export async function loadKit(base, id, levels) {
  const p = base + 'orang/' + id, k = kits[id] ??= { id, g: {} };
  const need = levels.filter(l => !k.g[l]);
  const [g, maps] = await Promise.all([
    Promise.all(need.map(l => gltf.loadAsync(`${p}-${l}.glb`))),
    k.maps || Promise.all([load(p + '-kepala.webp', 1), load(p + '-kepala-n.webp'), load(p + '-badan.webp', 1), load(p + '-badan-n.webp'), BALD.includes(id) ? null : load(p + '-rambut.webp', 1)])]);
  k.maps = maps; need.forEach((l, i) => { k.g[l] = g[i].scene; k.g[l].traverse(m => { if (m.isSkinnedMesh) markUpper(m, id); }); });
  if (!k.skin) measure(k);
  if (!k.head) { k.head = new T.MeshStandardMaterial({ map: maps[0], normalMap: maps[1], roughness: 0.56 }); k.head.onBeforeCompile = matteHair; k.head.customProgramCacheKey = () => 'head'; k.hair = maps[4] && new T.MeshLambertMaterial({ map: maps[4], alphaTest: 0.3, alphaToCoverage: true, side: T.DoubleSide }); }
  return k;
}
const SLEEVELESS = ['f03', 's02'];
function markUpper(m, id) {
  const g = m.geometry; if (part(m) !== 'badan' || g.attributes.upper) return;
  // a garment is one patch of the photo texture: join vertices that share triangles, then ask which bones move each patch
  const names = m.skeleton.bones.map(b => b.name), si = g.attributes.skinIndex, sw = g.attributes.skinWeight, N = si.count, a = new Float32Array(N), par = new Uint32Array(N).map((_, i) => i), I = g.index.array;
  const find = x => { while (par[x] !== x) x = par[x] = par[par[x]]; return x; }; for (let i = 0; i < I.length; i += 3) { par[find(I[i])] = find(I[i + 1]); par[find(I[i + 1])] = find(I[i + 2]); }
  const sum = new Map(); for (let i = 0; i < N; i++) { const r = find(i), v = sum.get(r) || [0, 0, 0]; v[2]++; for (let k = 0; k < 4; k++) { const n = names[si.getComponent(i, k)], w = sw.getComponent(i, k); if (/Spine\d|Clavicle|UpperArm|Forearm|Neck/.test(n)) v[0] += w; else if (/Thigh|Calf|Foot|Toe/.test(n)) v[1] += w; } sum.set(r, v); }
  for (let i = 0; i < N; i++) { const v = sum.get(find(i)); a[i] = v[0] / v[2] > 0.3 && v[1] / v[2] < 0.3 && !(SLEEVELESS.includes(id) && /Arm|arm/.test(names[si.getX(i)]) && sw.getX(i) > 0.5) ? 1 : 0; }
  g.setAttribute('upper', new T.BufferAttribute(a, 1));
}
/* read skin tone and shirt tone from the photo texture, so a shirt can be re-dyed without touching the skin */
function measure(k) {
  const im = k.maps[2].image, c = document.createElement('canvas'), N = c.width = c.height = 256, x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, N, N); const d = x.getImageData(0, 0, N, N).data;
  const src = Object.values(k.g)[0]; let mesh; src.traverse(m => { if (m.isSkinnedMesh && part(m) === 'badan') mesh = m; });
  const g = mesh.geometry, uv = g.attributes.uv, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, up = g.attributes.upper, names = mesh.skeleton.bones.map(b => b.name), lin = v => Math.pow(v / 255, 2.2);
  const at = i => { const o = ((clamp(uv.getY(i) * N | 0, 0, N - 1)) * N + clamp(uv.getX(i) * N | 0, 0, N - 1)) * 4; return [lin(d[o]), lin(d[o + 1]), lin(d[o + 2])]; };
  const med = l => [0, 1, 2].map(j => { const s = l.map(v => v[j]).sort((a, b) => a - b); return s[s.length >> 1] ?? 0.3; }), hand = [], shirt = [], chroma = c => { const s = c[0] + c[1] + c[2] + 0.02; return c.map(v => v / s); };
  for (let i = 0; i < uv.count; i++) if (sw.getX(i) > 0.7 && /Hand|Finger/.test(names[si.getX(i)])) hand.push(at(i));
  const skin = med(hand), sc = chroma(skin);
  for (let i = 0; i < uv.count; i++) if (up.getX(i) > 0.8) { const v = at(i), h = chroma(v); if (Math.hypot(h[0] - sc[0], h[1] - sc[1], h[2] - sc[2]) > 0.09) shirt.push(v); }
  k.skin = new T.Vector3(...sc); const s = med(shirt.length > 20 ? shirt : [[0.2, 0.2, 0.2]]); k.shirt = new T.Color().setRGB(...s); k.lum = Math.max(0.012, s[0] * 0.3 + s[1] * 0.59 + s[2] * 0.11);
}
/* a headscarf is the neutral cloth in the head texture; dyeing it leaves face and eyes alone */
export const SCARF = ['f06'];
export const SCARVES = ['#e8e4da', '#2f5d62', '#8c3b4a', '#33415c', '#b98a5e', '#6b5b7b', '#3f6b4a', '#c98f9a'];
function scarfMat(k, src, tint) {
  const key = 'scarf' + src.uuid + tint; if (cache[key]) return cache[key]; const m = src.clone(), u = { uTint: { value: new T.Color(tint) } };
  m.onBeforeCompile = s => { matteHair(s); Object.assign(s.uniforms, u); s.fragmentShader = 'uniform vec3 uTint;\n' + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
    { vec3 c=diffuseColor.rgb; float hi=max(c.r,max(c.g,c.b)), sat=(hi-min(c.r,min(c.g,c.b)))/(hi+.01), cl=(1.-smoothstep(.12,.24,sat))*smoothstep(.08,.16,hi); if(vMapUv.x<.36&&vMapUv.y>.83&&vMapUv.x>.2)cl=0.; diffuseColor.rgb=mix(c,uTint*clamp(hi/.72,0.,1.25),cl); }`); };
  m.customProgramCacheKey = () => 'scarf' + src.type; return cache[key] = m;
}
export function bodyMat(k, tint) {
  if (SCARF.includes(k.id)) tint = null;
  const key = k.id + (tint || ''); if (cache[key]) return cache[key];
  const m = new T.MeshStandardMaterial({ map: k.maps[2], normalMap: k.maps[3], roughness: 0.86 });
  if (tint) {
    const u = { uTint: { value: new T.Color(tint) }, uSkin: { value: k.skin }, uLum: { value: k.lum }, uWide: { value: k.id === 'm07' ? 2.4 : k.id === 'f05' ? 0.05 : 1 } };
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, u); s.vertexShader = 'attribute float upper;varying float vUp;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvUp=upper;');
      s.fragmentShader = 'varying float vUp;uniform vec3 uTint,uSkin;uniform float uLum,uWide;\n' + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        { vec3 c=diffuseColor.rgb; vec3 ch=c/(c.r+c.g+c.b+.02); float cloth=smoothstep(.05*uWide,.05*uWide+.05,distance(ch,uSkin))*smoothstep(.35,.65,vUp);
          float l=dot(c,vec3(.3,.59,.11))/uLum; if(uLum<.07)cloth*=1.-smoothstep(3.5,6.,l); diffuseColor.rgb=mix(c,uTint*clamp(l,.12,2.1)*mix(1.,.75,step(1.2,l)),cloth); }`);
    };
    m.customProgramCacheKey = () => 'tint';
  }
  return cache[key] = m;
}

/* ================= one person ================= */
const q = new T.Quaternion(), e1 = new T.Vector3(1, 0, 0), e2 = new T.Vector3(0, 1, 0), e3 = new T.Vector3(0, 0, 1);
export class Person {
  constructor(kit, tint, level, shadow) {
    this.kit = kit; this.tint = tint; this.scale = loadMoves.hip[kit.id] / loadMoves.hip.m10; this.shadow = shadow; this.g = new T.Group();
    this.pose = new Float32Array(STR); this.prev = new Float32Array(STR); this.cur = new Float32Array(STR);
    this.clip = M.idle; this.t = 0; this.sp = 1; this.fade = 1; this.fadeT = 0; this.x = this.z = this.yaw = 0;
    this.nod = [0, 0]; this.tilt = [0, 0]; this.twist = [0, 0];                       // springs: angle, velocity
    this.fist = 0; this.fistW = 0; this.jaw = 0; this.jawW = 0; this.angry = 0; this.shut = 0; this.blink = vr() * 4; this.size = 0.97 + vr() * 0.06;
    sample(this.clip, 0, this.cur); this.setLevel(level);
  }
  setLevel(l) {
    if (this.level === l || !this.kit.g[l]) return; this.level = l; if (this.body) { this.g.remove(this.body); this.body.traverse(m => m.isSkinnedMesh && m.skeleton.dispose()); }
    this.body = cloneSkinned(this.kit.g[l]); this.b = {}; this.face = [];
    this.body.traverse(m => {
      if (m.isBone) this.b[m.name] = m;
      if (!m.isSkinnedMesh) return; const n = part(m);
      m.material = n === 'badan' ? bodyMat(this.kit, this.tint) : SCARF.includes(this.kit.id) && this.tint ? scarfMat(this.kit, n === 'rambut' ? this.kit.hair : this.kit.head, this.tint) : n === 'rambut' ? this.kit.hair : this.kit.head; if (n !== 'badan') this.face.push(m);
      m.castShadow = this.shadow; m.receiveShadow = true; m.frustumCulled = false;
    });
    this.bones = loadMoves.bones.map(n => this.b[n]); this.root = this.bones[0]; this.rest = {};
    if (l === 'h') { for (const n of ['MJaw', 'LInnerEyebrow', 'RInnerEyebrow', 'MMiddleEyebrow', 'LEyeBlinkTop', 'REyeBlinkTop']) { const b = this.b['Bip01_' + n]; if (b) this.rest[n] = { b, p: b.position.clone(), q: b.quaternion.clone() }; } this.fing = []; for (const s of ['L', 'R']) for (const f of [1, 2, 3, 4]) for (const j of ['', '1', '2']) { const b = this.b[`Bip01_${s}_Finger${f}${j}`]; if (b) this.fing.push([b, b.quaternion.clone()]); } } else this.fing = [];
    this.body.scale.setScalar(this.size); this.g.add(this.body);
  }
  /* Switch moves. The hips stay where they are in the world and the old pose melts into the new one. */
  play(name, { fade = 0.2, at = 0, speed = 1, yaw } = {}) {
    const c = M[name]; this.settle(); this.prev.set(this.cur); this.prev[NB * 4] = this.prev[NB * 4 + 2] = 0;
    if (yaw !== undefined && yaw !== this.yaw) { q.setFromAxisAngle(e2, this.yaw - yaw).multiply(q2.set(this.prev[0], this.prev[1], this.prev[2], this.prev[3])).toArray(this.prev, 0); this.yaw = yaw; }
    this.name = name; this.clip = c; this.t = at; this.sp = speed; this.fade = fade; this.fadeT = 0; this.x0 = 0;
    sample(c, at, this.pose); this.ox = this.pose[NB * 4]; this.oz = this.pose[NB * 4 + 2]; blend(this.prev, this.pose, fade ? 0 : 1, this.cur); this.cur[NB * 4] = this.cur[NB * 4 + 2] = 0;
  }
  settle() { const s = this.scale * this.size, a = this.cur[NB * 4] * s, b = this.cur[NB * 4 + 2] * s, c = Math.cos(this.yaw), n = Math.sin(this.yaw); this.x += a * c + b * n; this.z += b * c - a * n; this.cur[NB * 4] = this.cur[NB * 4 + 2] = 0; this.ox = this.pose[NB * 4]; this.oz = this.pose[NB * 4 + 2]; }
  get done() { return !this.clip.loop && this.t >= this.clip.dur; }
  hips(out) { const s = this.scale * this.size, a = this.cur[NB * 4] * s, b = this.cur[NB * 4 + 2] * s, c = Math.cos(this.yaw), n = Math.sin(this.yaw); return out.set(this.x + a * c + b * n, this.cur[NB * 4 + 1] * s, this.z + b * c - a * n); }
  hit(nod, tilt, twist) { this.nod[1] += nod; this.tilt[1] += tilt; this.twist[1] += twist; }
  advance(dt) {
    const c = this.clip; this.t += dt * this.sp; if (c.loop && this.t > c.dur) this.t %= c.dur; this.fadeT += dt;
    sample(c, this.t, this.pose); if (!c.loop) { this.pose[NB * 4] -= this.ox; this.pose[NB * 4 + 2] -= this.oz; }
    if (this.fadeT < this.fade) blend(this.prev, this.pose, smooth(this.fadeT / this.fade), this.cur); else this.cur.set(this.pose);
    for (const s of [this.nod, this.tilt, this.twist]) { s[1] += (-190 * s[0] - 15 * s[1]) * dt; s[0] = clamp(s[0] + s[1] * dt, -0.9, 0.9); }
    this.fistW += (this.fist - this.fistW) * Math.min(1, dt * 9); this.jawW += (this.jaw - this.jawW) * Math.min(1, dt * 14); this.blink -= dt; if (this.blink < -0.14) this.blink = 1.5 + vr() * 3.5;
  }
  apply() {
    const o = this.cur, B = this.bones, s = this.scale; for (let i = 0; i < NB; i++) B[i].quaternion.set(o[i * 4], o[i * 4 + 1], o[i * 4 + 2], o[i * 4 + 3]);
    this.root.position.set(o[NB * 4] * s, o[NB * 4 + 1] * s, o[NB * 4 + 2] * s); this.g.position.set(this.x, 0, this.z); this.g.rotation.y = this.yaw;
    const n = this.nod[0], l = this.tilt[0], w = this.twist[0];
    if (Math.abs(n) + Math.abs(l) + Math.abs(w) > 0.004) for (const [i, k] of [[3, 0.3], [4, 0.3], [5, 0.45], [6, 0.75]]) B[i].quaternion.multiply(q.setFromAxisAngle(e3, n * k)).multiply(q.setFromAxisAngle(e2, l * k)).multiply(q.setFromAxisAngle(e1, w * k));
    if (this.level === 'h') {
      for (const [b, r] of this.fing) b.quaternion.copy(r).multiply(q.setFromAxisAngle(e3, 0.25 + 1.1 * this.fistW));
      const r = this.rest; if (r.MJaw) r.MJaw.b.quaternion.copy(r.MJaw.q).multiply(q.setFromAxisAngle(e3, this.jawW));
      for (const k of ['LInnerEyebrow', 'RInnerEyebrow', 'MMiddleEyebrow']) if (r[k]) r[k].b.position.copy(r[k].p).x -= 0.007 * this.angry;
      const lid = Math.max(this.shut, this.blink < 0 ? 1 : 0.12 * this.angry); for (const k of ['LEyeBlinkTop', 'REyeBlinkTop']) if (r[k]) r[k].b.position.copy(r[k].p).x -= 0.0095 * lid;
    }
  }
  headless(v) { for (const m of this.face) m.visible = !v; }
  dispose() { this.g.removeFromParent(); this.body.traverse(m => m.isSkinnedMesh && m.skeleton.dispose()); }
}
const q2 = new T.Quaternion();

/* ================= spectators =================
   Every spectator is one instance; their recorded motion is baked into textures and played in the vertex shader. */
export const crowd = { time: { value: 0 }, hype: { value: 0.2 } };
export function bakeCrowd(kit, calm, wild) {
  const src = kit.g.c, rows = []; const p = new Person(kit, null, 'c', false), fps = 10, meshes = []; p.size = 1; p.body.scale.setScalar(1);
  p.body.traverse(m => m.isSkinnedMesh && meshes.push(m)); const V = meshes.reduce((a, m) => a + m.geometry.attributes.position.count, 0), set = [calm, wild].map(c => ({ c: M[c], n: Math.round(M[c].dur * fps) })), H = set[0].n + set[1].n;
  const W = V, pos = new Uint16Array(W * H * 4), nor = new Uint8Array(W * H * 4), v = new T.Vector3(), a = new T.Vector3(), bM = new T.Matrix4(), hf = T.DataUtils.toHalfFloat; let row = 0;
  for (const { c, n } of set) for (let f = 0; f < n; f++, row++) {
    sample(c, f / fps, p.cur); p.cur[NB * 4] = p.cur[NB * 4 + 2] = 0; p.apply(); p.g.position.set(0, 0, 0); p.g.rotation.y = 0; p.g.updateMatrixWorld(true); let i = row * W;
    for (const m of meshes) { m.skeleton.update(); const P = m.geometry.attributes.position, N = m.geometry.attributes.normal, si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight;
      for (let k = 0; k < P.count; k++, i++) { m.getVertexPosition(k, v); let best = 0, bw = -1; for (let j = 0; j < 4; j++) if (sw.getComponent(k, j) > bw) { bw = sw.getComponent(k, j); best = si.getComponent(k, j); } bM.multiplyMatrices(m.skeleton.bones[best].matrixWorld, m.skeleton.boneInverses[best]).multiply(m.bindMatrix); a.fromBufferAttribute(N, k).transformDirection(bM); v.applyMatrix4(m.matrixWorld); pos.set([hf(v.x), hf(v.y), hf(v.z), 0], i * 4); nor.set([a.x * 127 + 128, a.y * 127 + 128, a.z * 127 + 128, 255], i * 4); } }
  }
  const mk = (d, type) => { const t = new T.DataTexture(d, W, H, T.RGBAFormat, type); t.needsUpdate = true; return t; }, tp = mk(pos, T.HalfFloatType), tn = mk(nor, T.UnsignedByteType); let base = 0; p.dispose();
  return { count: H, parts: meshes.map(m => { const g = new T.BufferGeometry(), n = m.geometry.attributes.position.count, id = new Float32Array(n); for (let i = 0; i < n; i++) id[i] = base + i; base += n; g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('uv', m.geometry.attributes.uv); g.setAttribute('vid', new T.BufferAttribute(id, 1)); g.setIndex(m.geometry.index); return { g, name: part(m) }; }), tp, tn, set, fps };
}
export function crowdMesh(kit, bake, spots) {
  const out = new T.Group(), M4 = new T.Matrix4(), info = new Float32Array(spots.length * 2), one = new T.Vector3(), up = new T.Vector3(0, 1, 0); spots.forEach((_, i) => { info[i * 2] = vr() * 60; info[i * 2 + 1] = 0.06 + vr() * 0.94; });
  for (const { g, name } of bake.parts) {
    const gg = g.clone(); gg.setAttribute('info', new T.InstancedBufferAttribute(info, 2)); const src = name === 'badan' ? { map: kit.maps[2] } : name === 'rambut' ? { map: kit.maps[4], alphaTest: 0.4, side: T.DoubleSide } : { map: kit.maps[0] };
    const m = new T.MeshLambertMaterial(src), n0 = bake.set[0].n, n1 = bake.set[1].n;
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { tp: { value: bake.tp }, tn: { value: bake.tn }, uT: crowd.time, uH: crowd.hype });
      s.vertexShader = `attribute float vid;attribute vec2 info;uniform highp sampler2D tp;uniform sampler2D tn;uniform float uT,uH;
        vec3 pf(float r){return texelFetch(tp,ivec2(int(vid),int(r)),0).xyz;}\n` + s.vertexShader.replace('#include <beginnormal_vertex>', `
        float ft=(uT+info.x)*${bake.fps.toFixed(1)}; float a0=mod(floor(ft),${n0}.),a1=mod(a0+1.,${n0}.),b0=mod(floor(ft),${n1}.),b1=mod(b0+1.,${n1}.),fu=fract(ft),wild=smoothstep(info.y-.05,info.y+.05,uH);
        vec3 objectNormal=texelFetch(tn,ivec2(int(vid),int(wild>.5?b0+${n0}.:a0)),0).xyz*2.-1.;`)
        .replace('#include <begin_vertex>', `vec3 transformed=vec3(0.); if(wild<1.)transformed+=mix(pf(a0),pf(a1),fu)*(1.-wild); if(wild>0.)transformed+=mix(pf(b0+${n0}.),pf(b1+${n0}.),fu)*wild;`);
    }; m.customProgramCacheKey = () => 'crowd' + n0 + '_' + n1;
    const I = new T.InstancedMesh(gg, m, spots.length); I.frustumCulled = false;
    spots.forEach((p, i) => { M4.makeRotationY(p.yaw).setPosition(p.x, p.y, p.z); M4.scale(one.setScalar(p.s)); I.setMatrixAt(i, M4); I.setColorAt(i, p.c); }); out.add(I);
  }
  return out;
}
