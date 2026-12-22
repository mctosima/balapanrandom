import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { Rider, prepareRider, prepareTack } from './rider.js';
import * as snd from './sound.js';

/* ================= helpers ================= */
const $ = s => document.querySelector(s);
const rnd = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;   // decides results
const vr = Math.random;                                                          // looks only
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const mix = (a, b, u) => a + (b - a) * u;
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const cut = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s;
const num = (v, d = 1) => v.toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const Q = new URLSearchParams(location.search);
const MAX_N = 200, STORE = 'balapanrandom:v1';      // same list as the main app
const SAMPLE = ['Budi','Siti','Agus','Dewi','Rizky','Putri','Bayu','Ayu','Fajar','Intan','Dimas','Nanda'];
const SILKS = ['#d3241b','#f4f4f0','#1457b8','#f2c21a','#14803c','#101418','#7a2a9c','#ef7d16','#19a5b8','#e85a9b','#7d1523','#93c83e'];
const COATS = ['#ffffff','#8d7468','#4a4040','#ffd9a8','#c9a084','#6b5148'];      // multiplied over the bay coat

/* ================= settings ================= */
const S = { names: '', duration: 20, winners: 1, sound: true, fall: 'kadang', mode: 'race3d' };
let raw = {};
try { raw = JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch (e) {}
S.names = raw.names || SAMPLE.join('\n');
S.duration = clamp(+raw.duration || 20, 10, 60); S.winners = clamp(+raw.winners || 1, 1, 10); S.sound = raw.sound !== false; S.fall = ['kadang', 'selalu', 'tidak'].includes(raw.fall) ? raw.fall : 'kadang';
// names from the start page or a shared link: #n=Budi|Siti
const linked = new URLSearchParams(location.hash.slice(1)).get('n');
if (linked) S.names = linked.split('|').join('\n');
if (!document.createElement('canvas').getContext('webgl2')) { location.replace('../#m=race3d&n=' + encodeURIComponent(S.names.split('\n').filter(Boolean).join('|'))); throw new Error('WebGL 2 tidak tersedia'); }
if (linked) history.replaceState(null, '', location.pathname + location.search);
if (Q.get('jatuh')) S.fall = Q.get('jatuh');
if (Q.get('n')) S.names = Array.from({ length: clamp(+Q.get('n') || 12, 2, MAX_N) }, (_, i) => SAMPLE[i % 12] + (i > 11 ? ' ' + (i + 1) : '')).join('\n');
const save = () => { try { localStorage.setItem(STORE, JSON.stringify({ ...raw, ...S })); } catch (e) {} };
const parseNames = () => S.names.split('\n').map(s => s.trim()).filter(Boolean);
const winnersOf = n => Math.min(S.winners, Math.max(1, n - 1));

/* ================= renderer + scene ================= */
const field = $('#field'), tagCv = $('#tags'), tc = tagCv.getContext('2d');
const gl = new T.WebGLRenderer({ canvas: $('#gl'), antialias: true, powerPreference: 'high-performance' });
gl.toneMapping = T.ACESFilmicToneMapping; gl.toneMappingExposure = 0.95;
gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFShadowMap;
const scene = new T.Scene(), cam = new T.PerspectiveCamera(30, 1, 0.3, 3000);
scene.fog = new T.Fog('#aebccb', 180, 900);
const sun = new T.DirectionalLight('#fff0d6', 3.1);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 26, bottom: -26, near: 1, far: 140 });
scene.add(sun, sun.target);
let W = 1, H = 1, PR = Math.min(2, devicePixelRatio || 1);
function resize() {
  const r = field.getBoundingClientRect(); if (!r.width) return;
  W = r.width; H = r.height;
  gl.setPixelRatio(PR); gl.setSize(W, H, false); cam.aspect = W / H; cam.updateProjectionMatrix();
  const d = Math.min(2, devicePixelRatio || 1); tagCv.width = W * d; tagCv.height = H * d; tc.setTransform(d, 0, 0, d, 0, 0);
  if (R) rowHeight();
}

/* ================= assets ================= */
const A = {};
const FEET = ['Front_Hoof_L', 'Front_Hoof_R', 'Hind_Hoof_L', 'Hind_Hoof_R'];
async function loadAssets() {
  const G = new GLTFLoader(), X = new T.TextureLoader(), u = f => 'assets/' + f;
  const [hi, lo, jock, hdr, sky, dirt, dirtN, grass] = await Promise.all([
    G.loadAsync(u('horse.glb')), G.loadAsync(u('horse-lite.glb')), G.loadAsync(u('rider.glb')), new HDRLoader().loadAsync(u('sky-1k.hdr')),
    X.loadAsync(u('sky.jpg')), X.loadAsync(u('dirt.jpg')), X.loadAsync(u('dirt-n.jpg')), X.loadAsync(u('grass.jpg'))]);
  hdr.mapping = sky.mapping = T.EquirectangularReflectionMapping; sky.colorSpace = dirt.colorSpace = grass.colorSpace = T.SRGBColorSpace;
  scene.environment = hdr; scene.environmentIntensity = 0.75; scene.background = sky; scene.backgroundIntensity = 0.95;
  for (const t of [dirt, dirtN, grass]) { t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; }
  Object.assign(A, { hi, lo, dirt, dirtN, grass }); prepareRider(jock); A.tack = prepareTack(hi, [lo]);
  // Ground speed each gait was authored for: how fast a planted hoof travels backwards.
  A.v0 = {};
  const probe = cloneSkinned(hi.scene), mx = new T.AnimationMixer(probe), v = new T.Vector3();
  for (const name of ['Walk', 'Trot', 'Gallop']) {
    const clip = T.AnimationClip.findByName(hi.animations, name), act = mx.clipAction(clip); act.play();
    const N = 80, tr = FEET.map(() => []);
    for (let i = 0; i <= N; i++) { mx.setTime(clip.duration * i / N * 0.9999); probe.updateMatrixWorld(true); FEET.forEach((f, k) => { probe.getObjectByName(f).getWorldPosition(v); tr[k].push([v.y, v.z]); }); }
    const sp = [];
    for (const p of tr) { const lowest = Math.min(...p.map(q => q[0])); for (let i = 1; i < p.length; i++) if (p[i][0] < lowest + 0.035 && p[i][1] < p[i - 1][1]) sp.push((p[i - 1][1] - p[i][1]) / (clip.duration / N)); }
    sp.sort((a, b) => a - b); A.v0[name] = sp[sp.length >> 1] || 6;
    if (name === 'Gallop') { let best = 1e9; for (let i = 0; i < N; i++) { const z = tr[0][i][1] + tr[1][i][1] - 0.6 * (tr[0][i][0] + tr[1][i][0]); if (z < best) { best = z; A.fold = i / N; } } }   // forelegs tucked under
    act.stop();
  }
}

/* one shader tweak: break up texture tiling with a second, larger sample */
function untile(m, amount = 1) {
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
    diffuseColor.rgb *= 1.0;
    vec3 flat_ = texture2D(map, vec2(0.5), 9.0).rgb * diffuse;
    diffuseColor.rgb = mix(flat_, diffuseColor.rgb, ${amount.toFixed(2)}) * (0.82 + 0.36 * smoothstep(0.2, 0.8, texture2D(map, vMapUv * 0.073 + 0.31).g / max(0.1, texture2D(map, vec2(0.5), 9.0).g) * 0.5));`); };
  return m;
}

/* ================= track ================= */
let world = null;
const box = (w, h, d, m) => { const b = new T.Mesh(new T.BoxGeometry(w, h, d), m); b.castShadow = b.receiveShadow = true; return b; };
function signTexture(text, bg, fg, w = 1024, h = 160) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, w, h); x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = `800 ${h * 0.62}px "Google Sans Flex", system-ui, sans-serif`; x.fillText(text, w / 2, h * 0.53, w * 0.94);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t;
}
function dispose(o) { o.traverse(m => { if (m.geometry && !m.isSkinnedMesh) m.geometry.dispose(); if (m.userData.own) [].concat(m.material).forEach(x => { x.map && x.userData.ownMap && x.map.dispose(); x.dispose(); }); }); }
function buildWorld(L, width, gate, names) {
  if (world) { scene.remove(world); dispose(world); }
  world = new T.Group(); scene.add(world);
  const x0 = -70, x1 = L + 190, len = x1 - x0, mid = (x0 + x1) / 2;
  const plane = (w, d, tex, tile, keep, opt) => {
    const g = new T.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2);
    const uv = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i)) / tile, p.getZ(i) / tile);
    const m = new T.Mesh(g, untile(new T.MeshStandardMaterial({ map: tex, roughness: 1, ...opt }), keep)); m.receiveShadow = true; return m;
  };
  const grass = plane(3000, 3000, A.grass, 5, 0.3, { color: '#7d9f4c' }); grass.position.set(mid, -0.03, 0); world.add(grass);
  const dirt = plane(len, width + 3, A.dirt, 4, 0.5, { color: '#e6c6a4', normalMap: A.dirtN, normalScale: new T.Vector2(0.45, 0.45) }); dirt.position.set(mid, 0, width / 2); world.add(dirt);

  // rails: white tube on posts, both sides
  const white = new T.MeshStandardMaterial({ color: '#f5f5f2', roughness: 0.45 });
  const posts = Math.floor(len / 3), pg = new T.CylinderGeometry(0.045, 0.045, 1.1, 8), pm = new T.InstancedMesh(pg, white, posts * 2), M = new T.Matrix4();
  for (let i = 0; i < posts; i++) { M.setPosition(x0 + i * 3, 0.55, -1.2); pm.setMatrixAt(i, M); M.setPosition(x0 + i * 3, 0.55, width + 1.2); pm.setMatrixAt(posts + i, M); }
  pm.castShadow = true; pm.frustumCulled = false; world.add(pm);
  for (const z of [-1.2, width + 1.2]) { const g = new T.CylinderGeometry(0.075, 0.075, len, 10); g.rotateZ(Math.PI / 2); const r = new T.Mesh(g, white); r.position.set(mid, 1.12, z); r.castShadow = true; world.add(r); }

  // sponsor-style boards along the far rail carry participants' names
  const cheer = shuffle(names), nb = Math.min(24, Math.floor(L / 26));
  for (let i = 0; i < nb; i++) {
    const own = i % 2, tex = signTexture(own ? 'Ayo ' + cut(cheer[(i >> 1) % cheer.length], 16) : 'Undian Acak', own ? '#f5f5f2' : '#005ea3', own ? '#0a2b50' : '#ffffff');
    const m = new T.MeshStandardMaterial({ map: tex, roughness: 0.6 }); m.userData.ownMap = true;
    const b = new T.Mesh(new T.PlaneGeometry(8, 1.25), m); b.userData.own = true; b.position.set(14 + i * (L / nb), 0.68, -3.2); world.add(b);
  }

  // finish: line on the ground and an arch
  const cx = document.createElement('canvas'); cx.width = 32; cx.height = 256; const q = cx.getContext('2d');
  for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { q.fillStyle = (i + j) % 2 ? '#111' : '#fff'; q.fillRect(j * 16, i * 16, 16, 16); }
  const lt = new T.CanvasTexture(cx); lt.wrapT = T.RepeatWrapping; lt.repeat.y = width / 10; lt.magFilter = T.NearestFilter; lt.colorSpace = T.SRGBColorSpace;
  const line = new T.Mesh(new T.PlaneGeometry(1.2, width + 2.2), new T.MeshStandardMaterial({ map: lt, roughness: 0.9 })); line.rotation.x = -Math.PI / 2; line.position.set(L + 0.6, 0.015, width / 2); line.receiveShadow = true; world.add(line);
  const arch = (x, text, bg, fg) => {
    for (const z of [-1.9, width + 1.9]) { const p = box(0.35, 6.4, 0.35, white); p.position.set(x, 3.2, z); world.add(p); }
    const tex = signTexture(text, bg, fg, 2048, 150), m = new T.MeshStandardMaterial({ map: tex, roughness: 0.6 }), side = new T.MeshStandardMaterial({ color: bg }); m.userData.ownMap = true;
    const b = new T.Mesh(new T.BoxGeometry(0.4, 1.35, width + 4.2), [m, m, side, side, side, side]); b.userData.own = true; b.castShadow = true; b.position.set(x, 6.1, width / 2); world.add(b);
  };
  arch(L + 0.6, 'FINIS', '#e3bd45', '#0a2b50');
  for (let d = 100; d < L; d += 100) { const p = box(0.12, 3.2, 0.12, white); p.position.set(L - d, 1.6, -1.8); world.add(p); const m = new T.MeshStandardMaterial({ map: signTexture(d + ' m', '#c3241c', '#fff', 256, 128) }); m.userData.ownMap = true; const s = new T.Mesh(new T.PlaneGeometry(1.7, 0.85), m); s.userData.own = true; s.position.set(L - d, 3.3, -1.7); world.add(s); }

  // starting stalls
  if (gate) {
    const steel = new T.MeshStandardMaterial({ color: '#1f4f3c', roughness: 0.5, metalness: 0.3 }), g = new T.Group();
    for (let i = 0; i <= gate.n; i++) { const z = gate.z0 + (i - 0.5) * gate.gap; for (const x of [-2.6, 1.55]) { const p = box(0.09, 2.7, 0.09, steel); p.position.set(x, 1.35, z); g.add(p); } const rail = box(4.1, 0.5, 0.07, white); rail.position.set(-0.52, 1.15, z); g.add(rail); }
    const top = box(0.5, 0.45, gate.n * gate.gap + 0.4, steel); top.position.set(1.5, 2.9, gate.z0 + (gate.n - 1) / 2 * gate.gap); g.add(top); world.add(g);
  }

  // grandstand behind the far rail near the finish, with a seated crowd
  const concrete = new T.MeshStandardMaterial({ color: '#b9bcc0', roughness: 0.9 }), SL = Math.min(130, L * 0.5), sx = L - SL / 2 + 14, rows = 11;
  for (let r = 0; r < rows; r++) { const s = box(SL, 0.55 * (r + 1) + 0.6, 1.05, concrete); s.position.set(sx, (0.55 * (r + 1) + 0.6) / 2, -13 - r * 1.05); s.castShadow = false; world.add(s); }
  const roof = box(SL + 4, 0.35, 15, new T.MeshStandardMaterial({ color: '#e9edf2', roughness: 0.5 })); roof.position.set(sx, 11.6, -19.5); roof.rotation.x = -0.07; world.add(roof);
  const back = box(SL, 11.4, 0.4, new T.MeshStandardMaterial({ color: '#48617e', roughness: 0.8 })); back.position.set(sx, 5.7, -25.4); world.add(back);
  for (let i = 0; i <= 8; i++) { const c = box(0.35, 11.5, 0.35, white); c.position.set(sx - SL / 2 + SL * i / 8, 5.7, -24.6); world.add(c); }
  const seats = [], per = Math.floor(SL / 0.72);
  for (let r = 0; r < rows; r++) for (let i = 0; i < per; i++) if (vr() < 0.8) seats.push([sx - SL / 2 + 0.4 + i * 0.72 + (vr() - 0.5) * 0.2, 0.55 * (r + 1) + 0.6, -13 - r * 1.05]);
  const cloth = ['#2a3444','#5e3531','#a39f95','#4d6379','#5a574f','#7f6b43','#39493f','#7f8a94','#1f2226','#6e5044'].map(c => new T.Color(c)), skin = ['#8a5a3c','#b07a54','#6d452d','#c89470'].map(c => new T.Color(c));
  const bodyG = new T.CapsuleGeometry(0.2, 0.42, 3, 8), headG = new T.SphereGeometry(0.125, 10, 8);
  const cm = new T.MeshLambertMaterial(); crowdTime = { value: 0 }; crowdHype = { value: 0.15 };
  cm.onBeforeCompile = s => { s.uniforms.uT = crowdTime; s.uniforms.uH = crowdHype; s.vertexShader = 'uniform float uT,uH;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat ph=float(gl_InstanceID%997)*2.39; transformed.y+=max(0.,sin(uT*(5.+mod(ph,3.))+ph))*.32*uH; transformed.x+=sin(uT*1.3+ph)*.04;'); };
  const B = new T.InstancedMesh(bodyG, cm, seats.length), D = new T.InstancedMesh(headG, cm, seats.length); M.identity();
  seats.forEach((p, i) => { M.setPosition(p[0], p[1] + 0.45, p[2]); B.setMatrixAt(i, M); M.setPosition(p[0], p[1] + 0.98, p[2]); D.setMatrixAt(i, M); B.setColorAt(i, cloth[Math.floor(vr() * cloth.length)]); D.setColorAt(i, skin[Math.floor(vr() * skin.length)]); });
  world.add(B, D);
}
let crowdTime = { value: 0 }, crowdHype = { value: 0 };

/* ================= dust ================= */
const DN = 900, dust = { i: 0, p: new Float32Array(DN * 3), v: new Float32Array(DN * 3), a: new Float32Array(DN), s: new Float32Array(DN) };
{
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(dust.p, 3)); g.setAttribute('life', new T.BufferAttribute(dust.a, 1)); g.setAttribute('size', new T.BufferAttribute(dust.s, 1));
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { h: { value: 800 } },
    vertexShader: 'attribute float life,size;uniform float h;varying float a;void main(){vec4 p=modelViewMatrix*vec4(position,1.);a=life;gl_Position=projectionMatrix*p;gl_PointSize=life>0.?size*(1.7-life)*projectionMatrix[1][1]*h/-p.z:0.;}',
    fragmentShader: 'varying float a;void main(){float d=length(gl_PointCoord-.5);if(a<=0.||d>.5)discard;gl_FragColor=vec4(.62,.47,.34,a*.2*smoothstep(.5,.05,d));}' });
  dust.mesh = new T.Points(g, m); dust.mesh.frustumCulled = false; scene.add(dust.mesh);
}
function puff(x, z, v, big = 1) {
  const i = dust.i = (dust.i + 1) % DN;
  dust.p.set([x, 0.08, z], i * 3); dust.v.set([v * 0.25 + (vr() - 0.5) * 1.5, 0.7 + vr() * 1.1, (vr() - 0.5) * 1.4], i * 3); dust.a[i] = 1; dust.s[i] = (0.35 + vr() * 0.5) * big;
}
function stepDust(dt) {
  for (let i = 0; i < DN; i++) if (dust.a[i] > 0) { dust.a[i] -= dt * 1.1; for (let k = 0; k < 3; k++) dust.p[i * 3 + k] += dust.v[i * 3 + k] * dt; dust.v[i * 3] *= 1 - dt * 2; dust.v[i * 3 + 1] -= 1.6 * dt; }
  for (const k of ['position', 'life', 'size']) dust.mesh.geometry.attributes[k].needsUpdate = true;
  dust.mesh.material.uniforms.h.value = H * PR * 0.5;
}

/* ================= horses ================= */
const coatMats = new Map();
function coatFor(mat, k) {
  if (mat.name !== 'Coat' || !k) return mat;
  const key = mat.uuid + k; if (!coatMats.has(key)) { const m = mat.clone(); m.color.multiply(new T.Color(COATS[k])); coatMats.set(key, m); } return coatMats.get(key);
}
const _a = new T.Vector3(), _b = new T.Vector3(), _c = new T.Vector3();
class Horse {
  constructor(i, name, n) {
    this.i = i; this.name = name; this.a = SILKS[i % 12]; this.b = SILKS[(i * 5 + 1 + Math.floor(i / 12) * 3) % 12]; if (this.a === this.b) this.b = SILKS[(i + 4) % 12];
    this.g = new T.Group(); this.g.rotation.y = Math.PI / 2;
    const src = n <= 24 ? A.hi : A.lo, coat = (i * 7 + 3 * Math.floor(i / 6)) % COATS.length;
    this.body = cloneSkinned(src.scene); this.tilt = new T.Group(); this.tilt.matrixAutoUpdate = false; this.tilt.add(this.body);
    this.body.traverse(m => { if (m.isMesh) { m.material = coatFor(m.material, coat); m.castShadow = true; m.receiveShadow = n <= 24; m.frustumCulled = false; } });
    this.rider = new Rider(this.body, this.a, this.b, i + 1, n <= 60); this.g.add(this.tilt, this.rider.root);
    this.mx = new T.AnimationMixer(this.body);
    this.act = {}; for (const k of ['Idle', 'Walk', 'Trot', 'Gallop']) { const c = this.act[k] = this.mx.clipAction(T.AnimationClip.findByName(src.animations, k)); c.play(); c.setEffectiveWeight(0); }
    this.ph = vr(); this.act.Idle.time = vr() * 4; this.k = 0.97 + vr() * 0.06;
  }
  pose(dt, v, seen) {
    if (this.down !== undefined && R.t > this.down) return this.crash(R.t - this.down);
    // gait by speed: stand, walk, trot, gallop; stride rate matches ground speed so hooves do not skate
    const wI = 1 - smooth(v / 1.2), wG = smooth((v - 6) / 4), wT = (1 - wG) * smooth((v - 2.2) / 2), wW = Math.max(0, 1 - wI - wT - wG);
    const w = { Idle: wI, Walk: wW, Trot: wT, Gallop: wG };
    let rate = 0, tot = 0; for (const k of ['Walk', 'Trot', 'Gallop']) { const dur = this.act[k].getClip().duration; rate += w[k] * v / A.v0[k] / dur; tot += w[k]; }
    rate = tot ? clamp(rate / tot, 0, 2.35) * this.k : 0;
    this.ph += rate * dt; this.idle = (this.idle || 0) + dt;
    // big fields: refresh each skeleton every 2nd or 3rd frame, in turns
    if (!seen || (R.n > 40 && (tick + this.i) % (R.n > 100 ? 3 : 2) && this.posed)) return;
    this.posed = true; dt = this.idle; this.idle = 0;
    for (const k in w) { this.act[k].setEffectiveWeight(w[k]); if (k !== 'Idle') this.act[k].time = (this.ph % 1) * this.act[k].getClip().duration; else this.act[k].time = (this.act[k].time + dt) % 4; }
    this.mx.update(0);
    this.g.updateMatrixWorld(true);
    this.rider.ride(this.g, smooth((v - 4) / 6), this.ph, R.phase === 'result' && this === R.final[0] ? performance.now() / 1000 : 0);
  }
  /* stumble, roll onto the side, slide, lie still, then stand up again. s: seconds since the stumble */
  crash(s) {
    const key = (tab) => { let i = 0; while (i < tab.length - 2 && s > tab[i + 1][0]) i++; const [t0, a] = tab[i], [t1, b] = tab[i + 1]; return mix(a, b, smooth((s - t0) / (t1 - t0))); };
    const pitch = key([[0, 0], [0.24, 0.3], [0.5, 0.52], [0.85, 0.2], [1.1, 0], [2.3, 0], [2.8, -0.12], [3.2, -0.34], [3.8, 0]]);
    const roll = key([[0, 0], [0.22, 0.06], [0.5, 0.5], [0.95, 1.6], [1.15, 1.5], [1.3, 1.5708], [2.3, 1.5708], [2.9, 0.5], [3.3, 0.12], [3.8, 0]]);
    const h = key([[0, 1.15], [0.24, 0.9], [0.5, 0.74], [0.9, 0.36], [1.05, 0.44], [1.25, 0.33], [2.3, 0.33], [2.9, 0.56], [3.3, 0.9], [3.8, 1.15]]);
    this.tilt.matrix.makeTranslation(0, h, 0).multiply(_m.makeRotationZ(-roll)).multiply(_m.makeRotationX(pitch)).multiply(_m.makeTranslation(0, -1.15, 0));
    // legs: gallop runs down into a tucked position, kicks a little while down, then blends to standing
    if (this.fall0 === undefined) { this.fall0 = this.ph % 1; let d = A.fold - this.fall0; if (d < 0.15) d += 1; this.fallD = d; }
    const w = smooth((s - 2.9) / 0.8); this.ph = this.fall0 + this.fallD * (1 - Math.exp(-s / 0.22)) + 0.1 * Math.sin(s * 5) * smooth(s - 0.6) * (1 - smooth((s - 1.8) / 0.8));
    for (const k in this.act) this.act[k].setEffectiveWeight(k === 'Gallop' ? 1 - w : k === 'Idle' ? w : 0);
    this.act.Gallop.time = ((this.ph % 1 + 1) % 1) * this.act.Gallop.getClip().duration; this.act.Idle.time = s % 4; this.mx.update(0); this.g.updateMatrixWorld(true);
    if (s < 0.3) this.rider.ride(this.g, 1, this.ph, 0);
    else { if (this.rider.mode === 'ride') { this.rider.ride(this.g, 1, this.ph, 0); this.rider.throwOff(scene, _a.set(this.v0 * 0.56, 2.5, 0.55)); } this.rider.fall(s - 0.3); }
  }
}
const _m = new T.Matrix4();

/* ================= race model ================= */
let R = null, horses = [];
function makeCurve(T_) {
  // progress 0..1: gather speed out of the gate, then small random surges
  const N = 300, c = [0, 1, 2].map(() => ({ a: 0.02 + rnd() * 0.055, f: 0.5 + rnd() * 2.4, p: rnd() * 6.283 })), t = new Float32Array(N + 1); let acc = 0;
  for (let i = 1; i <= N; i++) { const u = (i - 0.5) / N; let v = 1; for (const k of c) v += k.a * Math.sin(6.283 * k.f * u + k.p); acc += v * (0.1 + 0.9 * smooth(u * T_ / 3.2)); t[i] = acc; }
  for (let i = 1; i <= N; i++) t[i] /= acc; return t;
}
const V = 16.5;                                   // metres per second, a real gallop
function posAt(r, t) {
  if (r.down !== undefined && t > r.down) { const s = t - r.down; return r.xd + r.v0 * 0.6 * (1 - Math.exp(-s / 0.6)); }
  if (t >= r.T) { const s = t - r.T; const e = r === R.final[0] ? 4.4 : 3.1; return R.L + e * s + (r.vf - e) * 2.6 * (1 - Math.exp(-s / 2.6)); }
  const f = clamp(t / r.T, 0, 1) * 300, i = Math.floor(f), c = r.curve[i] + (r.curve[Math.min(300, i + 1)] - r.curve[i]) * (f - i);
  return -r.off + (R.L + r.off) * c;
}
function setupRace() {
  for (const h of horses) { scene.remove(h.g); h.rider.dispose(); }
  const names = parseNames().slice(0, MAX_N), n = Math.max(1, names.length), D = S.duration;
  const per = Math.min(n, n > 60 ? 22 : 16), gap = n > 60 ? 1.25 : 1.5, width = Math.max(13, per * gap + 1), z0 = (width - (per - 1) * gap) / 2, L = Math.round(V * D * 0.93 / 5) * 5;
  const lanes = shuffle([...names.keys()]);
  horses = names.map((nm, i) => new Horse(i, nm, n));
  R = { t: 0, D, L, n, width, horses, order: horses.slice(), phase: 'grid', shot: '', lastBoard: 0, lastSay: 0, lead: null, said: {}, hoof: 0 };
  horses.forEach((h, i) => { const s = lanes[i], row = Math.floor(s / per); h.z = z0 + (s % per) * gap; h.off = row * 4.2 + 0.4; h.x = -h.off; h.vz = 0; h.v = 0; h.g.position.set(h.x, 0, h.z); scene.add(h.g); });
  buildWorld(L, width, n <= 16 ? { n: per, gap, z0 } : null, names.length ? names : ['Peserta']);
  R.zoneK = winnersOf(n);
  resize(); buildBoard();
}
function drawResult() {
  // The whole result is decided here: one independent uniform number per participant.
  const u = horses.map(() => rnd()), mn = Math.min(...u), tail = Math.min(R.D * 0.1, 3);
  horses.forEach((h, i) => { h.T = R.D + (u[i] - mn) * tail; h.curve = makeCurve(h.T); h.vf = (R.L + h.off) * (h.curve[300] - h.curve[296]) / (4 / 300 * h.T); });
  R.final = horses.slice().sort((a, b) => a.T - b.T); R.minT = R.D; R.faller = null;
  // A fall never changes who wins: it can only happen to the participant already drawn last.
  const p = S.fall === 'selalu' ? 1 : S.fall === 'kadang' ? 0.4 : 0;
  if (R.n >= 4 && R.n > R.zoneK + 1 && rnd() < p) {
    const h = R.faller = R.final[R.n - 1]; h.down = R.D * (0.4 + rnd() * 0.17);
    const a = posAt(h, h.down - 0.01); h.xd = posAt(h, h.down); h.v0 = (h.xd - a) / 0.01;
  }
  R.maxT = Math.max(...horses.filter(h => h !== R.faller).map(h => h.T));
}

function stepRace(dt) {
  const t = R.t += dt;
  for (const h of horses) { const x = posAt(h, t) + (h.dx || 0); h.v = dt > 0 ? (x - h.x) / dt : h.v; h.x = x; h.want = t > R.minT + 0.6 && h === R.final[0] ? 1.7 : R.phase === 'result' ? 0 : h.down && t > h.down - 4 ? 2.6 : t > 2.5 ? -0.9 : 0; }
  // once over the line the finishing time counts, not who coasts further afterwards
  const out = h => h.down !== undefined && t > h.down, done = h => !out(h) && t >= h.T;
  R.order.sort((a, b) => out(a) ? 1 : out(b) ? -1 : done(a) ? (done(b) ? a.T - b.T : -1) : done(b) ? 1 : b.x - a.x);
  // sideways: drift to the rail, give way to neighbours
  // steer around anyone on the ground
  const F = R.faller, spots = F && t > F.down ? [[F.x, F.z, 2.3], ...(F.rider.mode === 'fall' ? [[F.rider.root.position.x, F.rider.root.position.z, 1.7]] : [])] : [];
  for (const h of horses) if (h !== F) for (const [x, z, w] of spots) { const dx = x - h.x, dz = h.z - z; if (dx > -2 && dx < 24 && Math.abs(dz) < w) { h.want += (w - Math.abs(dz)) * 5 * (dz > 0.6 ? 1 : -1); h.dodge = t; } }
  const o = horses.slice().sort((a, b) => b.x - a.x);
  for (let i = 0; i < o.length; i++) for (let j = i + 1; j < o.length; j++) {
    const dx = o[i].x - o[j].x; if (dx > 6.5) break;
    const need = 1.3 * smooth(1 - (dx - 3.1) / 3.4); let dz = o[i].z - o[j].z; if (Math.abs(dz) >= need) continue;
    if (Math.abs(dz) < 0.01) dz = (o[i].i - o[j].i) * 0.01;
    const f = (need - Math.abs(dz)) * 2.4 * Math.sign(dz); if (o[i] !== F || t < F.down - 4) o[i].want += f * (dx > 2 ? 0.35 : 1); if (o[j] !== F || t < F.down - 4) o[j].want -= f;
  }
  for (const h of horses) {
    if (h.down !== undefined && t > h.down) { h.vz *= Math.exp(-dt * 3); h.z = Math.min(h.z + h.vz * dt, R.width - 3.2); continue; }
    const lim = t - h.dodge < 0.4 ? 4 : h === F ? 2.4 : 1.9; h.vz += (clamp(h.want, -lim, lim) - h.vz) * Math.min(1, dt * (lim > 2 ? 7 : 4));
    h.z += h.vz * dt; if (h.z < 0.5) { h.z = 0.5; h.vz = Math.max(0, h.vz); } if (h.z > R.width - (h.down ? 3.2 : 0.5)) { h.z = R.width - (h.down ? 3.2 : 0.5); h.vz = Math.min(0, h.vz); }
  }
}

/* ================= cameras ================= */
const C = { p: new T.Vector3(), l: new T.Vector3(), f: 30, fresh: true };
function director(dt) {
  const o = R.order, lead = o[0], k = Math.min(o.length, 8), pack = o.slice(0, k), W_ = R.width, tall = W / H < 1;
  const fx = pack.reduce((s, h) => s + h.x, 0) / k, sp = Math.max(9, lead.x - pack[k - 1].x), pr = lead.x / R.L, toEnd = R.L - lead.x, ph = R.phase;
  let shot, p = [0, 0, 0], l = [0, 0, 0], f = 30, hard = 3.2;
  if (ph === 'grid') { const a = CALM ? 0 : Math.sin(performance.now() / 5200) * 1.6; shot = 'grid'; p = [10.5, 2.3, W_ * 0.5 + 6 + a]; l = [-1.2, 1.35, W_ * 0.5 + (tall ? 1 : 0)]; f = clamp(18 + W_ * 1.15, 30, 46); }
  else if (ph === 'result') { const w = R.final[0]; shot = 'winner'; p = [w.x + 6.2, 1.75, w.z + 5.2]; l = [w.x + 0.1, tall ? 0.7 : 1, w.z]; f = tall ? 46 : 32; hard = 14; }
  else if (R.t < Math.min(2.6, R.D * 0.16)) { shot = 'break'; p = [15, 2.1, W_ + 3.5]; l = [fx + 1, 1.3, W_ * 0.5]; f = 40; }
  else if (toEnd < 30 || R.t >= R.minT) { shot = 'finish'; p = [R.L - 5, 3.2, W_ + 13]; l = [clamp(lead.x - 2, R.L - 24, R.L), 1.1, W_ * 0.42]; f = tall ? 48 : 34; hard = 5; }
  else if (R.faller && R.t > R.faller.down - 0.3 && R.t < R.faller.down + Math.min(4.4, R.D * 0.24)) {
    // cut to the incident and stay until horse and jockey are back on their feet
    const F = R.faller, s = Math.max(0, R.t - F.down), jx = F.rider.mode === 'fall' ? F.rider.at(Math.max(0, s - 0.3), _c).x : F.x + 0.6, mx_ = (F.x + jx) / 2;
    shot = 'fall'; p = [mx_ + 3.5, 4.7, F.z + 10.5]; l = [mx_ + 0.3, 0.75, F.z + 0.3]; f = clamp((Math.abs(jx - F.x) + 6.5) * (tall ? 6.5 : 3.9), 30, tall ? 70 : 46); hard = 7;
  }
  else if (pr < 0.34) shot = 'side';
  else if (pr < 0.47) { shot = 'front'; const mz = pack.reduce((s, h) => s + h.z, 0) / k; p = [lead.x + 15, 2, mz + 7]; l = [lead.x - 5, 1.25, mz * 0.8 + lead.z * 0.2]; f = tall ? 44 : 32; }
  else if (pr < 0.6) { shot = 'crane'; p = [fx - 21, 11.5, W_ + 9]; l = [fx + 4, 0.4, W_ * 0.35]; f = 34; }
  else shot = 'side2';
  if (shot === 'side' || shot === 'side2') { const d = 15, near = shot === 'side2'; p = [fx + (near ? 4 : 1), near ? 2.1 : 3, W_ + d]; const span = clamp(sp + 6, 15, near ? 27 : 34), dist = d + W_ * 0.6; l = [lead.x - span / 2 + 3, 1.35, W_ * 0.4]; p[0] = l[0] + (near ? 5 : 1); f = clamp(2 * Math.atan(span / 2 / dist / cam.aspect) * 57.3, 12, 48); }
  const jump = shot !== R.shot || C.fresh, e = jump ? 1 : 1 - Math.exp(-dt * hard); R.shot = shot; C.fresh = false;
  // follow shots move with the pack; only the residual is smoothed, so the camera never lags behind
  const vx = shot === 'finish' || shot === 'grid' || shot === 'break' ? 0 : shot === 'fall' ? R.faller.v * dt : lead.v * dt; if (!jump) { C.p.x += vx; C.l.x += vx; }
  C.p.lerp(_a.set(...p), e); C.l.lerp(_b.set(...l), e); C.f += (f - C.f) * e;
  cam.position.copy(C.p); if (!CALM && ph === 'run') { const s = performance.now() / 1000; cam.position.y += Math.sin(s * 2.1) * 0.015; } cam.lookAt(C.l);
  if (Math.abs(cam.fov - C.f) > 0.01) { cam.fov = C.f; cam.updateProjectionMatrix(); }
  sun.target.position.set(C.l.x, 0, R.width / 2); sun.position.set(C.l.x - 26, 52, R.width / 2 + 40);
}

/* ================= name tags ================= */
function drawTags() {
  tc.clearRect(0, 0, W, H); if (!R) return;
  const n = R.n, few = n <= 16, res = R.phase === 'result'; if (res) return;
  const list = R.phase === 'grid' && !few ? [] : few ? R.order : R.order.slice(0, 6), u = clamp(H / 900, 0.6, 1.5), fs = Math.round((few && n > 10 ? 18 : 21) * u), placed = [];
  tc.font = `700 ${fs}px "Google Sans Flex", system-ui, sans-serif`; tc.textBaseline = 'middle';
  const items = [];
  for (const h of list) { _a.set(h.x + 0.25, 2.75, h.z).project(cam); if (_a.z > 1 || Math.abs(_a.x) > 1.02 || Math.abs(_a.y) > 1.1) continue; items.push({ h, x: (_a.x + 1) / 2 * W, y: (1 - _a.y) / 2 * H, d: _a.z, rk: R.order.indexOf(h) }); }
  items.sort((a, b) => b.y - a.y);
  for (const it of items) {
    const txt = (R.phase === 'grid' || (it.h.down && R.t > it.h.down) ? '' : it.rk + 1 + '  ') + cut(it.h.name, 16), w = tc.measureText(txt).width + fs * 1.5, hh = fs * 1.5; let y = it.y - hh; const x = clamp(it.x - w / 2, 4, W - w - 4);
    for (let guard = 0; guard < 14; guard++) { const hit = placed.find(b => x < b.x + b.w + 3 && x + w + 3 > b.x && y < b.y + b.h + 3 && y + hh + 3 > b.y); if (!hit) break; y = hit.y - hh - 3.5; }
    placed.push({ x, y, w, h: hh });
    // ease toward the slot so tags do not twitch when horses swap places
    const o = it.h.tag, up = it.y - y; it.h.tag = o === undefined || CALM ? up : o + (up - o) * 0.18; y = it.y - it.h.tag; if (y < 4) continue;
    const win = R.phase !== 'grid' && it.rk < R.zoneK;
    if (it.h.tag > hh * 1.3) { tc.globalCompositeOperation = 'destination-over'; tc.strokeStyle = 'rgba(255,255,255,.75)'; tc.lineWidth = 1.5; tc.beginPath(); tc.moveTo(it.x, y + hh); tc.lineTo(it.x, it.y); tc.stroke(); tc.globalCompositeOperation = 'source-over'; }
    tc.fillStyle = win ? '#e3bd45' : 'rgba(10,43,80,.92)'; tc.beginPath(); tc.roundRect(x, y, w, hh, 3); tc.fill();
    tc.fillStyle = it.h.a; tc.fillRect(x, y, fs * 0.22, hh); tc.fillStyle = it.h.b; tc.fillRect(x + fs * 0.22, y, fs * 0.22, hh);
    tc.fillStyle = win ? '#2e2300' : '#fff'; tc.fillText(txt, x + fs * 0.85, y + hh / 2 + 1);
  }
}

/* ================= standings ================= */
const board = $('#board'); let rowH = 40, showN = 10;
function rowHeight() {
  const h = board.clientHeight; if (!h) return;
  rowH = clamp(h / Math.min(R.n, 14), 30, 64); showN = Math.max(1, Math.floor(h / rowH + 0.02)); board.style.setProperty('--rh', rowH + 'px');
  if (R.rows) { R.order.forEach(h => { h.rowK = -1; }); updateBoard(true); }
}
function buildBoard() {
  board.className = 'board'; board.scrollTop = 0; board.textContent = '';
  horses.forEach(h => { const li = document.createElement('li'); li.innerHTML = '<span class="rk"></span><span class="sw"></span><span class="nm"></span><span class="gp"></span>'; li.style.cssText = `--a:${h.a};--b:${h.b};opacity:0`; li.children[2].textContent = h.name; board.append(li); h.row = li; h.rowK = -1; });
  R.rows = true; $('#boardTitle').textContent = 'Posisi sementara'; rowHeight(); updateBoard(true);
}
function updateBoard(force) {
  const full = R.phase === 'result', ord = full ? R.final : R.order;
  ord.forEach((h, i) => {
    const vis = full || i < showN;
    if (h.rowK !== i || force) { h.row.style.transform = `translateY(${(full ? i : Math.min(i, showN)) * rowH}px)`; h.row.style.opacity = vis ? 1 : 0; h.row.children[0].textContent = i + 1; h.row.classList.toggle('win', i < R.zoneK); h.rowK = i; }
    if (vis) h.row.children[3].textContent = h.down !== undefined && (full || R.t > h.down) ? 'Jatuh' : full ? (i ? '+' : '') + num(i ? h.T - ord[0].T : h.T, 2) : i && R.phase === 'run' ? '+' + num(R.t >= h.T ? h.T - R.minT : R.t >= R.minT ? R.t - R.minT + (R.L - h.x) / V : (ord[0].x - h.x) / V) : '';
  });
  $('#more').hidden = full || R.n <= showN; $('#more').textContent = `dan ${R.n - showN} peserta lain`;
}

/* ================= commentary ================= */
function say(t) { $('#comm').textContent = t; if (R) R.lastSay = R.t; }
function comment() {
  const o = R.order.filter(h => !(h.down && R.t > h.down)), a = o[0], b = o[1], left = Math.round((R.L - a.x) / 10) * 10, quiet = R.t - R.lastSay;
  const F = R.faller;
  if (F && R.t > F.down + 0.25 && !R.said.d1) { R.said.d1 = 1; return say(`Insiden! ${F.name} terjatuh!`); }
  if (F && R.t > F.down + 3 && !R.said.d2 && R.t < R.minT - 1) { R.said.d2 = 1; return say(`Kuda dan joki ${F.name} bangkit lagi, keduanya selamat.`); }
  if (F && R.t > F.down && R.t < F.down + 3 && left > 100) return;
  if (R.t >= R.minT) { if (!R.said.win) { R.said.win = 1; say(`${R.final[0].name} menyentuh garis finis lebih dulu!`); } return; }
  if (left <= 100 && !R.said.f) { R.said.f = 1; R.lead = a; return say(`100 meter terakhir! ${a.name} di depan, ${b.name} mengejar.`); }
  if (left <= R.L / 2 && !R.said.h) { R.said.h = 1; R.lead = a; return say(`Setengah jarak: ${a.name} memimpin.`); }
  if (R.lead !== a && R.t > 3 && quiet > 1.6) { const was = R.lead; R.lead = a; return say(was ? `${a.name} menyalip ${was.name} dan memimpin.` : `${a.name} memimpin di awal lomba.`); }
  if (quiet > 3.4 && left > 100) { const gapM = a.x - b.x; const up = o.find((h, i) => h.rk5 !== undefined && h.rk5 - i >= Math.max(2, R.n * 0.15));
    say(up ? `${up.name} naik ke posisi ${o.indexOf(up) + 1}.` : gapM < 1 ? `${a.name} dan ${b.name} beradu sejajar.` : `${a.name} unggul ${num(gapM)} meter atas ${b.name}.`); o.forEach((h, i) => h.rk5 = i); }
}

/* ================= flow ================= */
const state = s => { document.body.dataset.state = s; };
let cdTimers = [];
function toGrid() {
  cdTimers.forEach(clearTimeout); cdTimers = []; $('#cd').hidden = true; $('#winner').hidden = true; $('#clock').textContent = '';
  dust.a.fill(0); setupRace(); C.fresh = true; snd.mix({ ramai: 0.35 }); snd.stopShots(); crowdHype.value = 0.12;
}
function start() {
  if (parseNames().length < 2) return;
  toGrid(); drawResult(); state('run'); resize(); buildBoard(); snd.on(S.sound); snd.mix({ ramai: 0.5 });
  say(`${R.n} peserta siap di garis start.`); $('#clock').textContent = '0,0 dtk';
  const cd = $('#cd'), go = () => { cd.hidden = true; R.phase = 'run'; snd.bell(1250, 5); say('Gerbang dibuka!'); snd.mix({ ramai: 0.45, sorak: 0.45, derap: 0.75 }, 0.5); crowdHype.value = 0.4; };
  if (Q.has('cepat')) return go();
  ['3', '2', '1'].forEach((c, i) => cdTimers.push(setTimeout(() => { cd.hidden = true; void cd.offsetWidth; cd.hidden = false; cd.textContent = c; snd.bell(620); }, 600 + i * 850)));
  cdTimers.push(setTimeout(go, 600 + 3 * 850));
}
function finish() {
  const w = R.final[0], K = R.zoneK; R.phase = 'result';
  // the camera cuts here, so give the winner clear space in front of the others
  const ahead = Math.max(...R.final.slice(1).filter(h => !h.down).map(h => h.x)); w.dx = Math.max(0, ahead + 3.5 - w.x); w.x += w.dx; w.z = R.width - 4.6; w.vz = 0;
 state('result');
  board.classList.add('final'); $('#boardTitle').textContent = 'Urutan finis (detik)'; updateBoard(true); board.tabIndex = 0;
  $('#wLabel').textContent = K > 1 ? `Juara 1 dari ${K} pemenang` : `Pemenang dari ${R.n} peserta`; $('#wName').textContent = w.name;
  $('#wSub').textContent = K > 1 ? 'Juga menang: ' + new Intl.ListFormat('id').format(R.final.slice(1, K).map(h => h.name)) : `Finis ${num(w.T, 2)} detik, unggul ${num(R.final[1].T - w.T, 2)} detik`;
  $('#winner').hidden = false; $('#btnDrop').textContent = K > 1 ? `Undi lagi tanpa ${K} pemenang` : `Undi lagi tanpa ${cut(w.name, 14)}`; $('#btnDrop').hidden = R.n - K < 2;
  $('#clock').textContent = num(w.T, 2) + ' dtk'; say(`Hasil resmi: ${w.name} juara.`); $('#wName').focus({ preventScroll: true }); snd.mix({ ramai: 0.4, sorak: 0.25 }, 1.8); snd.shot('tepuk', 0.7);
}
function toSetup() { state('setup'); toGrid(); say(''); refresh(); }
$('#setup').onsubmit = e => { e.preventDefault(); save(); start(); };
$('#btnAgain').onclick = start; $('#btnEdit').onclick = $('#btnStop').onclick = toSetup;
$('#btnSkip').onclick = () => { if (!R || R.phase === 'result') return; cdTimers.forEach(clearTimeout); $('#cd').hidden = true; R.phase = 'run'; R.skip = true; while (R.t < R.maxT + 2.6) stepRace(1 / 30); finish(); C.fresh = true; };
$('#btnDrop').onclick = () => { const gone = new Set(R.final.slice(0, R.zoneK).map(h => h.i)); S.names = parseNames().filter((_, i) => !gone.has(i)).join('\n'); save(); refresh(); start(); };
$('#btnFull').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
$('#btnSound').onclick = () => { S.sound = !S.sound; save(); refresh(); snd.on(S.sound); };

let ready = false, rebuild = 0;
function refresh() {
  const list = parseNames(), n = list.length, seen = new Map(); list.forEach(x => seen.set(x.toLowerCase(), (seen.get(x.toLowerCase()) || 0) + 1));
  const twice = list.find(x => seen.get(x.toLowerCase()) > 1);
  if ($('#names').value !== S.names) $('#names').value = S.names;
  $('#dur').value = S.duration; $('#durLabel').textContent = S.duration + ' detik'; $('#win').value = S.winners; $('#fall').value = S.fall; $('#count').textContent = n + ' peserta';
  const bad = n < 2 ? 'Isi minimal 2 nama.' : n > MAX_N ? `Maksimal ${MAX_N} nama. Hapus ${n - MAX_N} nama.` : '';
  $('#err').textContent = bad || (twice ? `Nama “${twice}” muncul lebih dari sekali. Tambahkan pembeda agar pemenang jelas.` : '');
  $('#btnStart').disabled = !ready || !!bad; $('#btnStart').textContent = ready ? 'Mulai balapan' : 'Memuat arena…';
  $('#btnSound').textContent = S.sound ? 'Suara: aktif' : 'Suara: mati'; $('#btnSound').setAttribute('aria-pressed', S.sound);
}
$('#names').oninput = e => { S.names = e.target.value; save(); refresh(); clearTimeout(rebuild); rebuild = setTimeout(() => { if (ready && document.body.dataset.state === 'setup') toGrid(); }, 700); };
$('#dur').oninput = e => { S.duration = +e.target.value; save(); refresh(); };
$('#btnShare').onclick = async e => {
  const b = e.currentTarget, url = new URL('../', location.href).href.split(/[?#]/)[0] + '#m=race3d&n=' + encodeURIComponent(parseNames().join('|'));
  try { await navigator.clipboard.writeText(url); b.textContent = 'Tautan disalin'; setTimeout(() => b.textContent = 'Salin tautan', 1800); } catch (err) { prompt('Salin tautan ini:', url); }
};
$('#fall').onchange = e => { S.fall = e.target.value; save(); };
$('#win').onchange = e => { S.winners = clamp(Math.round(+e.target.value) || 1, 1, 10); save(); refresh(); };

/* ================= loop ================= */
let tick = 0, last = 0, slow = 0, frames = 0; const perf = { ms: 0, n: 0 };
const frus = new T.Frustum(), pm4 = new T.Matrix4(), ball = new T.Sphere(new T.Vector3(), 2.4);
function frame(now) {
  requestAnimationFrame(frame); if (!R) return; tick++;
  const real = Math.min(0.1, (now - last) / 1000), t0 = performance.now(); last = now; let dt = Math.min(0.05, real);
  if (R.phase === 'run') {
    const toWin = R.minT - R.t, sf = R.faller ? R.t - R.faller.down : 9; if (sf > -0.05 && sf < 1.5 && !CALM) dt *= 0.5;
    if (toWin < 0.75 && toWin > -0.35) dt *= CALM ? 1 : 0.3;      // slow motion at the line
    stepRace(dt); comment(); $('#clock').textContent = num(Math.min(R.t, R.maxT)) + ' dtk';
    if (R.t - R.lastBoard > 0.2) { R.lastBoard = R.t; updateBoard(); }
    crowdHype.value = R.order[0].x > R.L * 0.7 ? 1 : 0.4; if (R.order[0].x > R.L * 0.75 && !R.said.roar) { R.said.roar = 1; snd.mix({ ramai: 0.3, sorak: 0.6, gemuruh: 0.8, derap: 0.6 }, 1.3); }
    if (R.t >= R.minT && !R.said.fin) { R.said.fin = 1; snd.shot('finis', 0.9); snd.mix({ ramai: 0.3, sorak: 0.6, gemuruh: 0.45, derap: 0.2 }, 1.6); }
    const F = R.faller; if (F && R.t > F.down) { const s = R.t - F.down; if (!R.said.crash) { R.said.crash = 1; snd.shot('ringkik', 0.5); snd.shot('jatuh', 0.8); snd.shot('kaget', 1, 0.25); snd.mix({ ramai: 0.3, sorak: 0.08, derap: 0.35 }, 0.25); } if (s > 3.2 && !R.said.up) { R.said.up = 1; if (!R.said.roar) snd.mix({ ramai: 0.45, sorak: 0.55, derap: 0.75 }, 0.8); snd.shot('tepuk', 0.35); }
      if (s > 0.3 && s < 1.5) for (let k = 0; k < 5; k++) puff(F.x + (vr() - 0.5) * 2.6, F.z + (vr() - 0.5) * 1.2, F.v * 1.6, 1.5); }
    if (R.t >= R.maxT + 2.4) finish();
  } else if (R.phase === 'result') stepRace(dt);
  crowdTime.value += dt; director(dt);
  cam.updateMatrixWorld(); frus.setFromProjectionMatrix(pm4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  for (const h of horses) {
    h.g.position.set(h.x, 0, h.z); if (!(h.down && R.t > h.down)) h.g.rotation.y = Math.PI / 2 - Math.atan2(h.vz, Math.max(4, h.v)) * 0.8;
    ball.center.set(h.x, 1.2, h.z); const seen = frus.intersectsSphere(ball); h.g.visible = seen; const was = Math.floor(h.ph * 2); h.pose(dt, R.phase === 'grid' ? 0 : h.v, seen);
    if (Math.floor(h.ph * 2) !== was && h.v > 6) { if (seen) for (let k = 0; k < (R.n > 60 ? 1 : 3); k++) puff(h.x - 0.9 + vr(), h.z + (vr() - 0.5) * 0.5, h.v); }
  }
  stepDust(dt); gl.render(scene, cam); drawTags();
  perf.ms += performance.now() - t0; perf.n++;
  // slow computer: lower the resolution first, then drop shadows
  if (document.visibilityState === 'visible' && real < 0.1) { slow += real; if (++frames === 90) { const avg = slow / 90; perf.fps = 1 / avg; if (avg > 0.026) { if (PR > 0.8) { PR = Math.max(0.75, PR * 0.78); resize(); } else if (gl.shadowMap.enabled && avg > 0.034) { gl.shadowMap.enabled = false; scene.traverse(m => m.material && [].concat(m.material).forEach(x => x.needsUpdate = true)); } } slow = frames = 0; } }
}

refresh(); new ResizeObserver(resize).observe(field);
document.fonts?.load('700 20px "Google Sans Flex"').catch(() => {});
loadAssets().then(() => { ready = true; toGrid(); refresh(); requestAnimationFrame(frame); if (Q.has('mulai')) start(); })
  .then(() => { const f = k => `assets/suara/${k}.mp3`; return snd.preload({ ramai: [f('ramai'), 9.9], sorak: [f('sorak'), 21], gemuruh: [f('gemuruh'), 16.5], derap: [f('derap'), 12.8] }, Object.fromEntries(['finis', 'jatuh', 'kaget', 'ringkik', 'tepuk'].map(k => [k, f(k)]))); })
  .catch(e => { console.error(e); $('#err').textContent = 'Arena 3D gagal dimuat. Periksa koneksi, lalu muat ulang halaman.'; });
// test hooks, only with ?uji
if (Q.has('uji')) {
window.__perf = perf;
window.__race = () => R;
window.__jump = t => { while (R.t < t) stepRace(1 / 60); C.fresh = true; };      // test hook
window.__snd = snd.debug;
}
