import * as T from 'three';
import { Person, IDS, MEN, WOMEN, SCARF, SCARVES, TINTS, DYE, clips, loadMoves, loadKit, bakeCrowd, crowd } from './people.js';
import { loadArena, buildArena, ring } from './arena.js';
import { lens, resizePost, render } from './post.js';
import { guess, keyOf } from './sosok.js';
import * as snd from '../3d/sound.js';

/* ================= helpers ================= */
const $ = s => document.querySelector(s);
const rnd = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;   // decides results
const vr = Math.random, vpick = a => a[Math.floor(vr() * a.length)];             // looks only
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, u) => a + (b - a) * u;
const smooth = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const cut = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s;
const num = (v, d = 1) => v.toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });
const turn = (a, b) => { let d = (b - a) % 6.2832; if (d > 3.1416) d -= 6.2832; if (d < -3.1416) d += 6.2832; return d; };
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const Q = new URLSearchParams(location.search);
const MAX_N = 200, STORE = 'balapanrandom:v1';      // same list as the other modes
const SAMPLE = ['Budi','Siti','Agus','Dewi','Rizky','Putri','Bayu','Ayu','Fajar','Intan','Dimas','Nanda'];

/* ================= settings ================= */
const S = { names: '', duration: 20, winners: 1, sound: true, mode: 'riot3d', sosok: {} };
let raw = {};
try { raw = JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch (e) {}
S.names = raw.names || SAMPLE.join('\n');
S.duration = clamp(+raw.duration || 20, 10, 60); S.winners = clamp(+raw.winners || 1, 1, 10); S.sound = raw.sound !== false;
if (raw.sosok && typeof raw.sosok === 'object') S.sosok = { ...raw.sosok };                     // name -> 'L' or 'P', only what the user set by hand
const link = new URLSearchParams(location.hash.slice(1)), linked = link.get('n');
if (linked) { S.names = linked.split('|').join('\n'); [...(link.get('g') || '')].forEach((c, i) => { const n = linked.split('|')[i]; if (n && (c === 'L' || c === 'P')) S.sosok[keyOf(n)] = c; }); }
if (!document.createElement('canvas').getContext('webgl2')) { location.replace('../#m=riot3d&n=' + encodeURIComponent(S.names.split('\n').filter(Boolean).join('|'))); throw new Error('WebGL 2 tidak tersedia'); }
if (linked) history.replaceState(null, '', location.pathname + location.search);
if (Q.get('n')) S.names = Array.from({ length: clamp(+Q.get('n') || 12, 2, MAX_N) }, (_, i) => SAMPLE[i % 12] + (i > 11 ? ' ' + (i + 1) : '')).join('\n');
const save = () => { try { localStorage.setItem(STORE, JSON.stringify({ ...raw, ...S })); } catch (e) {} };
const parseNames = () => S.names.split('\n').map(s => s.trim()).filter(Boolean);
const sexOf = n => S.sosok[keyOf(n)] || guess(n)[0];
const winnersOf = n => Math.min(S.winners, Math.max(1, n - 1));

/* ================= renderer + scene ================= */
const field = $('#field'), tagCv = $('#tags'), tc = tagCv.getContext('2d');
const gl = new T.WebGLRenderer({ canvas: $('#gl'), antialias: false, powerPreference: 'high-performance' });
gl.toneMapping = T.ACESFilmicToneMapping; gl.toneMappingExposure = 1.05; gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFShadowMap;
const scene = new T.Scene(), cam = new T.PerspectiveCamera(35, 1, 0.08, 300);
const key = new T.DirectionalLight('#ffe9cc', 3.3); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0005; key.shadow.normalBias = 0.02;
const rim = new T.DirectionalLight('#9cc4ff', 1.5), rim2 = new T.DirectionalLight('#ffd6a0', 0.7); rim.position.set(-9, 6, -10); rim2.position.set(10, 5, -7);
scene.add(key, key.target, rim, rim2);
let W = 1, H = 1, PR = Math.min(2, devicePixelRatio || 1), R = null;
function resize() {
  const r = field.getBoundingClientRect(); if (!r.width) return; W = r.width; H = r.height;
  gl.setPixelRatio(PR); gl.setSize(W, H, false); resizePost(Math.round(W * PR), Math.round(H * PR)); cam.aspect = W / H; cam.updateProjectionMatrix();
  const d = Math.min(2, devicePixelRatio || 1); tagCv.width = W * d; tagCv.height = H * d; tc.setTransform(d, 0, 0, d, 0, 0); if (R) rowHeight();
}

/* ================= contact effects ================= */
const DN = 500, dust = { i: 0, p: new Float32Array(DN * 3), v: new Float32Array(DN * 3), a: new Float32Array(DN), s: new Float32Array(DN) };
{
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(dust.p, 3)); g.setAttribute('life', new T.BufferAttribute(dust.a, 1)); g.setAttribute('size', new T.BufferAttribute(dust.s, 1));
  dust.mesh = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { h: { value: 800 } },
    vertexShader: 'attribute float life,size;uniform float h;varying float a;void main(){vec4 p=modelViewMatrix*vec4(position,1.);a=life;gl_Position=projectionMatrix*p;gl_PointSize=life>0.?size*(1.7-life)*projectionMatrix[1][1]*h/-p.z:0.;}',
    fragmentShader: 'varying float a;void main(){float d=length(gl_PointCoord-.5);if(a<=0.||d>.5)discard;gl_FragColor=vec4(.55,.52,.48,a*.07*smoothstep(.5,.05,d));}' }));
  dust.mesh.frustumCulled = false; scene.add(dust.mesh);
}
function puff(x, y, z, k, sp) { for (; k > 0; k--) { const i = dust.i = (dust.i + 1) % DN, a = vr() * 6.283, v = sp * (0.4 + vr()); dust.p.set([x, y, z], i * 3); dust.v.set([Math.cos(a) * v, 0.15 + vr() * 0.5, Math.sin(a) * v], i * 3); dust.a[i] = 0.7 + vr() * 0.3; dust.s[i] = 0.25 + vr() * 0.45; } }
function stepDust(dt) {
  for (let i = 0; i < DN; i++) if (dust.a[i] > 0) { dust.a[i] -= dt * 1.2; for (let k = 0; k < 3; k++) { dust.p[i * 3 + k] += dust.v[i * 3 + k] * dt; dust.v[i * 3 + k] *= 1 - dt * 2.4; } }
  for (const k of ['position', 'life', 'size']) dust.mesh.geometry.attributes[k].needsUpdate = true; dust.mesh.material.uniforms.h.value = H * PR * 0.5;
}

/* ================= the bout =================
   The elimination order is drawn first; everything below only acts it out. */
const PUNCH = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10', 'p1m', 'p2m', 'p4m', 'p5m'], KICK = ['k1', 'k2', 'k3', 'k4', 'k1m', 'k3m'], HEAVY = ['p1', 'p2', 'p4', 'p8', 'p10', 'p1m', 'p2m', 'p4m', 'k1', 'k2', 'k1m', 'p3'];
const GUARD = ['g1', 'g2', 'g3'], FALLS = ['f1', 'f1m', 'f2', 'f2m', 'f3', 'f3m'];
let men = [], kits = [], scarf0 = null;
const v1 = new T.Vector3(), v2 = new T.Vector3(), v3 = new T.Vector3();
const dist = (a, b) => Math.hypot(a.p.x - b.p.x, a.p.z - b.p.z), toward = (a, b) => Math.atan2(b.p.x - a.p.x, b.p.z - a.p.z);

function setupRiot() {
  for (const m of men) m.p.dispose();
  const names = parseNames().slice(0, MAX_N), n = Math.max(1, names.length), D = S.duration, R0 = clamp(2.6 + 1.05 * Math.sqrt(n), 5, 17.5), level = n <= 36 ? 'h' : 'l';
  const cast = { L: MEN, P: WOMEN }, used = { L: Math.floor(vr() * MEN.length), P: Math.floor(vr() * WOMEN.length) }, seenTint = {};
  men = names.map((name, i) => {
    const sex = sexOf(name), id = cast[sex][used[sex]++ % cast[sex].length], kit = kits[IDS.indexOf(id)], lap = seenTint[id] = (seenTint[id] ?? -1) + 1;
    const tint = SCARF.includes(id) ? SCARVES[(lap + (scarf0 ??= Math.floor(vr() * 8))) % SCARVES.length] : lap ? TINTS[(i * 5 + lap * 3) % TINTS.length] : DYE[id] || null, p = new Person(kit, tint, level, n <= 90);
    scene.add(p.g); return { i, name, sex, p, color: tint || '#' + kit.shirt.getHexString(), st: 'free', foe: null, kos: 0, te: Infinity, want: 0, busy: 0, run: 0, out: false, guard: vpick(GUARD) };
  });
  // spread out, everyone facing the middle
  const spots = []; for (let i = 0; i < n; i++) { let best = null, bd = -1; for (let k = 0; k < 14; k++) { const a = vr() * 6.283, r = (R0 - 0.9) * Math.sqrt(vr()), c = [Math.cos(a) * r, Math.sin(a) * r]; const d = Math.min(9, ...spots.map(s => Math.hypot(s[0] - c[0], s[1] - c[1]))); if (d > bd) { bd = d; best = c; } } spots.push(best); }
  men.forEach((m, i) => { const [x, z] = n === 2 ? [i ? 1.7 : -1.7, 0] : spots[i]; m.p.x = x; m.p.z = z; m.p.yaw = n === 2 ? (i ? -1.571 : 1.571) : Math.atan2(-x, -z) + (vr() - 0.5) * 0.7; m.p.play(vpick(['ang1', 'ang2', 'look', 'idle']), { fade: 0, at: vr() * 2 }); m.p.angry = 0.6; });
  R = { t: 0, clock: 0, D, n, R0, Rc: R0, phase: 'grid', ev: [], live: men.slice(), elim: [], strikes: [], order: men.slice(), final: null, said: {}, lastSay: 0, lastBoard: 0, slow: 0, zoneK: winnersOf(n), shake: 0, follow: null };
  Object.assign(R, buildArena(scene, R0, names.length ? names : ['Peserta'], fans, bakes, n > 90 ? 520 : 820)); ring.r.value = R0; resize(); buildBoard();
}
function drawResult() {
  const n = R.n, order = shuffle(men), t0 = Math.min(3, R.D * 0.17), tEnd = R.D - Math.min(5, R.D * 0.28), times = [];
  for (let k = 0; k < n - 2; k++) times.push(t0 + (tEnd - t0) * clamp(Math.pow((k + 1) / (n - 1), 1.2) + (vr() - 0.5) * 0.5 / n, 0, 1));
  times.sort((a, b) => a - b); times.push(R.D);                      // the last duel always ends at the full duration
  R.ev = order.slice(0, n - 1).map((v, k) => { v.te = times[k]; return { te: times[k], v, k }; });
  R.final = order.slice().reverse();
}
const release = m => { if (m.foe && m.foe.foe === m) m.foe.foe = null; m.foe = null; };

function stepRiot(dt) {
  const t = R.t += dt, live = R.live;
  const u = smooth((t - 1.5) / (R.D - 3)); R.Rc = mix(R.R0, Math.min(R.R0, 3.7), u);
  if (R.phase === 'run') { pairUp(t); strikes(t); }
  for (const m of men) move(m, dt, t);
  // keep bodies apart
  const act = men.filter(m => m.st !== 'down' && m.st !== 'aside');
  for (let i = 0; i < act.length; i++) for (let j = i + 1; j < act.length; j++) {
    const a = act[i], b = act[j], dx = b.p.x - a.p.x, dz = b.p.z - a.p.z, need = a.foe === b || b.foe === a ? 0.62 : a.st === 'leave' || b.st === 'leave' ? 0.55 : 1.05, d2 = dx * dx + dz * dz; if (d2 > need * need || d2 < 1e-6) continue;
    const d = Math.sqrt(d2), f = (need - d) / d * Math.min(1, dt * 5) * 0.5; a.p.x -= dx * f; a.p.z -= dz * f; b.p.x += dx * f; b.p.z += dz * f;
  }
  for (const m of men) m.p.advance(dt);
  if (R.phase === 'run' && !R.winner && t - R.lastSay > 4.5 && live.length > 2) { const top = live.reduce((a, b) => b.kos > a.kos ? b : a); say(top.kos > 1 ? `${top.name} sudah menjatuhkan ${top.kos} lawan.` : `Masih ${live.length} peserta bertahan.`); }
}
function pairUp(t) {
  const live = R.live, single = live.filter(m => !m.foe && m.st === 'free' && t >= m.busy).sort((a, b) => a.te - b.te);
  for (const s of single) if (!s.foe) { let b = null, bd = 1e9; for (const o of single) if (o !== s && !o.foe) { const d = dist(s, o); if (d < bd) { bd = d; b = o; } } if (b) { s.foe = b; b.foe = s; s.next = b.next = t + 0.7 + vr() * 0.5; s.lead = b.lead = null; } }
  // somebody is about to go down but has no opponent who outlasts them: the nearest fighter steps in
  for (const e of R.ev) {
    if (e.te - t > 2.3) break; if (e.a || e.v.out) continue; const v = e.v;
    if (v.foe && v.foe.te > e.te + 0.3 && !v.foe.hunt) { e.a = v.foe; v.foe.hunt = e; continue; }
    let b = null, bd = 1e9; for (const pass of [0.8, 0.02]) { for (const o of live) { if (o === v || o.te < e.te + pass || o.hunt || o.st === 'hit') continue; const d = dist(v, o); if (d < bd) { bd = d; b = o; } } if (b) break; }
    if (b) { release(v); release(b); b.foe = v; v.foe = b; b.hunt = e; e.a = b; b.next = v.next = 1e9; }
  }
}
function strikes(t) {
  // the blow that decides: started so that it lands exactly on time
  for (const e of R.ev) {
    if (e.te - t > 1.2) break; if (e.go || e.v.out) continue; if (!e.a || e.a.out) { e.a = R.live.find(m => m !== e.v && m.te > e.te); if (!e.a) continue; }
    e.clip ??= e.hint || vpick(HEAVY); const c = clips[e.clip], s = e.te - c.hit; if (t < s) continue;
    e.go = true; begin(e.a, e.v, e.clip, e.te, 'ko', t - s, e);
  }
  // everything else is sparring
  const seen = new Set();
  for (const a of R.live) {
    const b = a.foe; if (!b || seen.has(a) || seen.has(b) || b.foe !== a) continue; seen.add(a); seen.add(b);
    if (a.st !== 'free' || b.st !== 'free' || t < Math.max(a.next || 0, b.next || 0) || dist(a, b) > 1.75) continue;
    const s = vr() < 0.5, x = s ? a : b, y = s ? b : a, k = vr() < 0.22 ? vpick(KICK) : vpick(PUNCH), c = clips[k], end = t + c.hit;
    if (Math.min(a.te, b.te) < end + 1.35 || (a.hunt && a.hunt.te < end + 1.35) || (b.hunt && b.hunt.te < end + 1.35)) continue;
    begin(x, y, k, end, c.hit >= 0.5 && vr() < 0.28 ? 'duck' : 'hit', 0); a.next = b.next = end + 0.45 + vr() * 0.55;
  }
  // several blows can fall inside one frame: always settle them in the drawn order
  R.strikes.sort((a, b) => a.tc - b.tc || (a.e?.k ?? -1) - (b.e?.k ?? -1));
  for (const s of R.strikes) {
    if (!s.landed && t >= s.tc) { s.landed = true; land(s, t); }
    if (s.kind === 'duck' && !s.ducked && t >= s.tc - 0.5) { s.ducked = true; if (s.v.st === 'free') { s.v.st = 'hit'; s.v.until = t + 1; s.v.p.play('duck', { fade: 0.12, at: 0.3 }); } }
  }
  R.strikes = R.strikes.filter(s => !s.landed || t < s.tc + 0.6);
}
function begin(a, v, clip, tc, kind, late, e) {
  const c = clips[clip], w = toward(a, v), d = dist(a, v), k = a.p.scale * a.p.size;
  a.st = 'atk'; a.until = tc - c.hit + c.dur * 0.94; a.p.play(clip, { fade: 0.16, at: Math.max(0, late), yaw: w }); a.p.jaw = 0.1; a.run = 0;
  if (kind === 'ko') { v.st = 'brace'; if (v.run) guard(v, 0.2); v.p.yaw = v.p.yaw; }
  R.strikes.push({ a, v, clip, c, t0: R.t, tc, kind, e, need: c.reach * k + (/^k/.test(clip) ? 0.16 : clip === 'p3' ? 0 : clip === 'p10' ? 0.06 : 0.13), d0: d });
}
function land(s, t) {
  const { a, v, c } = s, w = toward(a, v), kick = /^k/.test(s.clip), head = c.y > 1.36 && !/^k3|^k4/.test(s.clip), sx = c.side || 0, from = /m$/.test(s.clip) !== /^(p7|p8|k2)/.test(s.clip) ? 1 : -1, pan = clamp(v1.set(v.p.x, 1, v.p.z).project(cam).x, -1, 1) * 0.6 || 0;
  R.onHit?.(s); a.p.jaw = 0; const near = heard(v);
  if (s.kind === 'duck') { if (near > 0.3) snd.shot('erang' + (1 + Math.floor(vr() * 7)), 0.12 * near, 0, { pan }); return; }
  const pw = s.kind === 'ko' ? 1.5 : 0.55 + vr() * 0.5;
  snd.shot('pukul' + (1 + Math.floor(vr() * (s.kind === 'ko' ? 10 : 6))), (s.kind === 'ko' ? 0.95 : 0.42) * near, 0, { pan, rate: 0.9 + vr() * 0.2 });
  if (s.kind !== 'ko') {
    if (v.out) return; v.p.hit(head ? -9 * pw : 5 * pw, (vr() - 0.5) * 4, from * (head ? 7 : 3) * pw); v.p.jaw = 0.22; if (v.st === 'free') { v.st = 'hit'; v.until = t + 0.3; v.p.sp = 0.6; } v.push = [Math.sin(w) * 0.7 * pw, Math.cos(w) * 0.7 * pw];
    if (vr() < 0.4) snd.shot('erang' + (1 + Math.floor(vr() * 7)), 0.3 * near, 0.03, { pan, rate: 0.92 + vr() * 0.16 }); return;
  }
  // knocked down
  const fall = s.e.fall = kick || vr() < 0.45 ? vpick(['f1', 'f1m']) : vpick(FALLS), last = s.e === R.ev[R.ev.length - 1];
  v.out = true; v.st = 'down'; v.tDown = t; v.te = t; v.by = a; v.p.play(fall, { fade: fall[1] === '1' ? 0.13 : 0.1, yaw: w + Math.PI + (vr() - 0.5) * 0.3, speed: fall[1] === '1' ? 0.92 : 1.1, at: fall[1] === '2' ? 0.35 : 0 }); v.p.angry = 0; v.p.jaw = 0.32; v.p.fist = 0.1; v.p.hit(-10, 0, from * 8);
  const L = fall[1] === '1' ? 1.1 + vr() * 0.7 : 0.45; v.push = [Math.sin(w) * L * 3.2, Math.cos(w) * L * 3.2]; v.getUp = t + clips[fall].dur + 0.9 + vr() * 1.6;
  v.thud = t + (fall[1] === '1' ? 0.36 : fall[1] === '2' ? 0.72 : 0.55);
  a.kos++; a.hunt = null; release(v); if (a.foe === v) a.foe = null; a.busy = t + 0.7; R.live = R.live.filter(m => m !== v); R.elim.push(v); R.lastBoard = -9;
  if (!R.skip) { snd.shot('erang' + (1 + Math.floor(vr() * 7)), 0.55 * near, 0.04, { pan, rate: 0.85 + vr() * 0.15 }); if (near > 0.5 && t - (R.lastOoh || -9) > 1.8) { R.lastOoh = t; snd.shot('seru' + (1 + Math.floor(vr() * 4)), 0.5, 0.18); } }
  R.shake = Math.max(R.shake, last ? 1 : 0.6); R.hypeT = t;
  const n = R.n, al = R.live.length;
  if (al === 1) { R.winner = a; R.endAt = t + (CALM ? 2 : 2.7); say(`${a.name} orang terakhir yang bertahan!`); snd.shot('finis', 0.95, 0.1); snd.mix({ ramai: 0.3, sorak: 0.6, gemuruh: 0.7 }, 0.8); a.cheerAt = t + 0.75; }
  else if (al === 2) say(`Duel terakhir: ${R.live[0].name} melawan ${R.live[1].name}.`);
  else if (al === 3) say(`${a.name} menjatuhkan ${v.name}. Tersisa tiga peserta.`);
  else if (al === Math.ceil(n / 2) && n >= 8) say('Separuh peserta sudah tersingkir.');
  else if (t - R.lastSay > 1.5) say(`${a.name} ${vpick(['menjatuhkan', 'merobohkan', 'menumbangkan'])} ${v.name}.`);
  if (al === 2 && !R.said.duel) { R.said.duel = 1; snd.mix({ ramai: 0.3, sorak: 0.5, gemuruh: 0.6, laga: 0.4 }, 1.2); }
}
const heard = m => { if (R.skip) return 0; const d = Math.hypot(m.p.x - cam.position.x, m.p.z - cam.position.z); return clamp(1.25 - d / 16, 0.12, 1); };
function guard(m, fade = 0.25) { m.run = 0; m.p.play(m.guard, { fade, at: vr() * 2 }); }
function gait(m, name, speed) { if (m.gaitName !== name || !m.run) { m.p.play(name, { fade: 0.22, at: vr() * 0.3 }); m.gaitName = name; } m.run = 1; m.p.sp = speed / clips[name].v; }

function move(m, dt, t) {
  const p = m.p;
  if (m.push) { p.x += m.push[0] * dt; p.z += m.push[1] * dt; const k = Math.exp(-dt * (m.st === 'down' ? 3.2 : 6)); m.push[0] *= k; m.push[1] *= k; const r = Math.hypot(p.x, p.z), lim = R.R0 + 1.5; if (r > lim) { p.x *= lim / r; p.z *= lim / r; } }
  if (m.st === 'down') {
    if (m.thud && t >= m.thud) { p.hips(v1); puff(v1.x, 0.06, v1.z, 14, 2.4); snd.shot('jatuh' + (1 + Math.floor(vr() * 3)), 0.7 * heard(m)); m.thud = 0; R.shake = Math.max(R.shake, 0.35); p.jaw = 0.1; }
    p.shut = smooth((t - m.tDown - 0.5) * 3) * (t < m.getUp ? 1 : 0); if (t >= m.getUp) { m.st = 'rise'; p.play(vpick(['up1', 'up2', 'up3']), { fade: 0.55, speed: 1.15 }); p.fist = 0; } return;
  }
  if (m.st === 'rise') { p.shut = 0; if (p.done) { m.st = 'leave'; m.run = 0; p.hips(v1); m.exit = Math.atan2(v1.z, v1.x) + (vr() - 0.5) * 0.3; } return; }
  if (m.st === 'leave') {
    // walk off and watch the rest from the side
    const Re = R.R0 + 1.35, tx = Math.cos(m.exit) * Re, tz = Math.sin(m.exit) * Re, dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
    if (d < 0.25) { m.st = 'aside'; m.run = 0; p.play(vpick(['look', 'idle', 'clap', 'ang2']), { fade: 0.4, at: vr() * 2 }); return; }
    const sp = clamp(d * 0.9, 0.7, 1.25); gait(m, 'hurt', sp); p.yaw += turn(p.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 4); p.x += dx / d * sp * dt; p.z += dz / d * sp * dt; return;
  }
  if (m.st === 'aside') { p.yaw += turn(p.yaw, Math.atan2(-p.x, -p.z)) * Math.min(1, dt * 2.5); return; }
  p.angry = 1; p.fist = 1;
  if (R.winner === m) { if (t > m.cheerAt && m.st !== 'win') { m.st = 'win'; m.run = 0; p.play('ch2', { fade: 0.35 }); } if (m.st === 'win') { p.angry = 0; p.fist = 0.6; p.jaw = 0.18 + 0.12 * Math.sin(t * 5); const w = R.phase === 'result' || t > R.endAt - 1.6 ? Math.atan2(cam.position.x - p.x, cam.position.z - p.z) : p.yaw; p.yaw += turn(p.yaw, w) * Math.min(1, dt * 3); return; } }
  if (R.phase !== 'run') { p.fist = 0.5; return; }
  if (m.st === 'atk') {
    // step into range so the fist or foot really meets the target
    const s = R.strikes.find(s => s.a === m && !s.landed);
    if (s) { const v = s.v.p, dx = v.x - p.x, dz = v.z - p.z, d = Math.hypot(dx, dz) || 1, left = Math.max(dt, s.tc - t), go = (d - s.need) * Math.min(1, dt / left * 1.6), lim = 7 * dt; const k = clamp(go, -lim, lim) / d; p.x += dx * k; p.z += dz * k; p.yaw += turn(p.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 9); }
    if (t >= m.until) { m.st = 'free'; guard(m, 0.28); } return;
  }
  if (m.st === 'hit' && t >= m.until) { m.st = 'free'; p.jaw = 0; p.sp = 1; if (p.name === 'duck') guard(m, 0.25); }
  if (m.st === 'brace') { const f = R.strikes.find(s => s.v === m)?.a; if (f) p.yaw += turn(p.yaw, toward(m, f)) * Math.min(1, dt * 8); return; }
  const foe = m.foe, late = foe && (foe.hunt?.v === m || m.hunt); let gx = 0, gz = 0, face, stop = 1.22;
  if (foe) { gx = foe.p.x - p.x; gz = foe.p.z - p.z; face = Math.atan2(gx, gz); } else { let o = null, bd = 1e9; for (const x of R.live) if (x !== m) { const d = dist(m, x); if (d < bd) { bd = d; o = x; } } if (o) { gx = o.p.x - p.x; gz = o.p.z - p.z; face = Math.atan2(gx, gz); stop = 2.3; } else return; }
  const d = Math.hypot(gx, gz) || 1, err = d - stop; let vx = 0, vz = 0;
  if (err > (m.run ? 0.12 : 0.55) && m.st === 'free') { const sp = err > 1.3 ? (late ? 3.7 : 2.9) : 1.6; gait(m, err > 1.3 ? 'run' : 'walk', sp); vx = gx / d * sp; vz = gz / d * sp; }
  else { if (m.run || !GUARD.includes(p.name) && m.st === 'free') guard(m); const k = clamp(err * 1.6, -0.6, 0.6), c = foe ? 0.22 : 0; vx = gx / d * k + gz / d * c; vz = gz / d * k - gx / d * c; }
  const r = Math.hypot(p.x, p.z), over = r - (R.Rc - 0.45); if (over > 0) { const k = Math.min(1.6, over * 2.5) / r; vx -= p.x * k; vz -= p.z * k; }
  p.x += vx * dt; p.z += vz * dt; p.yaw += turn(p.yaw, face) * Math.min(1, dt * (m.run ? 7 : 5));
}

/* ================= cameras ================= */
const C = { p: new T.Vector3(), l: new T.Vector3(), f: 35, fresh: true, mode: 'auto', shot: '', a: null, b: null, until: 0, side: 1, off: 0, kos: 0, last: '' };
const headOf = (m, out) => { const b = m.p.bones[6]; b.updateWorldMatrix(true, false); return out.setFromMatrixPosition(b.matrixWorld); };
/* how much stands between the lens and the subject */
function blocked(px, pz, tx, tz, skip) { let s = 0; const dx = tx - px, dz = tz - pz, L2 = dx * dx + dz * dz; for (const m of men) { if (skip.includes(m)) continue; const ex = m.p.x - px, ez = m.p.z - pz, u = clamp((ex * dx + ez * dz) / L2, 0, 1), d = Math.hypot(ex - dx * u, ez - dz * u); if (d < 0.75) s += (m.st === 'down' ? 0.25 : 1) * (1.6 - d); if (Math.hypot(ex, ez) < 1.1) s += 2; } if (Math.hypot(px, pz) > R.Rb - 0.3) s += 1.5; return s; }
function frameShot(type, a, b, out) {
  // positions are built from the line between the two fighters, like a camera operator walking around them
  const tall = W / H < 1, ax = a.p.x, az = a.p.z, bx = b ? b.p.x : ax + Math.sin(a.p.yaw), bz = b ? b.p.z : az + Math.cos(a.p.yaw), mx = (ax + bx) / 2, mz = (az + bz) / 2; let dx = bx - ax, dz = bz - az; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
  const nx = dz * C.side, nz = -dx * C.side, o = C.off, wd = clamp(d, 1, 4), k = tall ? 1.5 : 1; let p, l, f, focus, blur = 0.55;
  if (type === 'wide') { const g = R.clock * 0.09 + C.off * 3, r = R.Rc * 0.95 + 5.5; p = [Math.cos(g) * r, 3.4 + R.Rc * 0.52, Math.sin(g) * r]; l = [0, 0.4, 0]; f = tall ? 62 : 40; blur = 0; }
  else if (type === 'top') { p = [0.01, R.Rc * 1.75 + 5.5, R.Rc * 0.6 + 0.8]; l = [0, 0, 0.1]; f = tall ? 62 : 42; blur = 0; }
  else if (type === 'side') { p = [mx + nx * (2.9 + wd * 0.35) * k + dx * o, 1.5, mz + nz * (2.9 + wd * 0.35) * k + dz * o]; l = [mx, 1.05, mz]; f = 36; }
  else if (type === 'low') { p = [mx + nx * 2.35 * k + dx * o * 1.6, 0.3, mz + nz * 2.35 * k + dz * o * 1.6]; l = [mx, 1.12, mz]; f = 46; }
  else if (type === 'close') { p = [mx + nx * (1.2 + wd * 0.6) * k + dx * o * 0.7, 1.6, mz + nz * (1.2 + wd * 0.6) * k + dz * o * 0.7]; l = [mx, 1.42, mz]; f = 34; blur = 0.9; }
  else if (type === 'ots') { p = [ax - dx * 0.95 + nx * 0.5, 1.74, az - dz * 0.95 + nz * 0.5]; l = [bx + nx * 0.02, 1.42, bz + nz * 0.02]; f = tall ? 50 : 36; blur = 0.9; focus = [bx, 1.5, bz]; }
  else if (type === 'face') { headOf(b || a, v3); const w = (b || a).p.yaw, fx = Math.sin(w), fz = Math.cos(w); p = [v3.x + fx * 0.88 + fz * C.side * 0.88, 1.56, v3.z + fz * 0.88 - fx * C.side * 0.88];   // in front of the face, whichever way it turns
    l = [v3.x, v3.y + 0.02, v3.z]; f = tall ? 34 : 25; blur = 1.1; }
  else { headOf(a, v3); const w = a.p.yaw; p = [v3.x + Math.sin(w) * 0.13, v3.y + 0.09, v3.z + Math.cos(w) * 0.13]; l = b ? headOf(b, v2).toArray() : [v3.x + Math.sin(w) * 3, 1.3, v3.z + Math.cos(w) * 3]; if (b) l[1] -= 0.12; f = 66; blur = 0.35; }
  out.p = p; out.l = l; out.f = f; out.focus = focus || l; out.blur = blur; return out;
}
const O = {}, O2 = {};
function cutTo(type, a, b, hold) {
  let best = 1e9, bs = 1, bo = 0; if (a) for (const s of [1, -1]) for (const o of [0, 0.7, -0.7, 1.2, -1.2]) { C.side = s; C.off = o; frameShot(type, a, b, O2); const c = blocked(O2.p[0], O2.p[2], O2.l[0], O2.l[2], type === 'pov' ? [a] : type === 'face' ? [b || a] : [a, b]) + Math.abs(o) * 0.12 + vr() * 0.15; if (c < best) { best = c; bs = s; bo = o; } }
  C.side = bs; C.off = a ? bo : vr() * 2; C.shot = type; C.a = a; C.b = b; C.until = R.clock + hold; C.fresh = true; C.cost = best; C.last = type; C.ev = null;
}
const busyPair = () => { const l = R.live.filter(m => m.foe && dist(m, m.foe) < 1.9); const m = vpick(l.length ? l : R.live); return [m, m.foe || R.live.find(x => x !== m)]; };
function director(dt) {
  R.clock += dt; const t = R.t, now = R.clock;
  if (R.phase === 'grid') { if (C.shot !== 'intro') { C.shot = 'intro'; C.fresh = true; C.off = vr() * 6; } const g = C.off + (CALM ? 0 : now * 0.07), r = R.R0 + 1.6; O.p = [Math.cos(g) * r, 2.1, Math.sin(g) * r]; O.l = [0, 0.95, 0]; O.f = W / H < 1 ? 62 : 44; O.focus = [Math.cos(g) * r * 0.45, 1, Math.sin(g) * r * 0.45]; O.blur = 0.3; }
  else if (R.phase === 'result' || (R.winner && t > R.endAt - 1.5)) {
    const w = R.winner; if (C.shot !== 'win') { C.shot = 'win'; C.fresh = true; w.p.hips(v1); let best = 1e9; for (let i = 0; i < 16; i++) { const g = i / 16 * 6.283, c = blocked(w.p.x + Math.cos(g) * 3, w.p.z + Math.sin(g) * 3, w.p.x, w.p.z, [w]) + vr() * 0.1; if (c < best) { best = c; C.off = g; } } C.t0 = now; }
    const g = C.off + (CALM ? 0 : (now - C.t0) * 0.05), tall = W / H < 1, r = tall ? 3.6 : 2.7; O.p = [w.p.x + Math.cos(g) * r, 1.5, w.p.z + Math.sin(g) * r]; O.l = [w.p.x, R.phase === 'result' ? (tall ? 0.95 : 0.98) : 1.25, w.p.z]; O.f = R.phase === 'result' ? 44 : 36; O.focus = [w.p.x, 1.4, w.p.z]; O.blur = 0.9;
  } else {
    const next = R.ev.find(e => !e.v.out && e.te - t > 0.75), soon = next && next.te - t < 2 && next.a, final = R.live.length <= 2 && R.ev.length > 0;
    if (C.mode === 'auto') {
      if (R.follow && !R.follow.out) { if (C.a !== R.follow || now > C.until) cutTo(vpick(['side', 'close', 'ots', 'low'].filter(x => x !== C.last)), R.follow, R.follow.foe || R.live.find(m => m !== R.follow), 2.6); }
      else if (now < 1.9 && R.n > 2) { if (C.shot !== 'wide') cutTo('wide', null, null, 1.9); }
      else if (C.ev ? now > C.until : (soon && now - C.cutAt > 0.9) || now > C.until) {
        if (soon) {
          const last = next === R.ev[R.ev.length - 1], pool = last ? ['side', 'low'] : ['side', 'close', 'low', 'face', 'ots', 'side', 'pov']; let bestT = null, bc = 1e9;
          for (const ty of pool.filter(x => x !== C.last).sort(() => vr() - 0.5).slice(0, 3)) { cutTo(ty, next.a, next.v, 9); if (C.cost < bc - 0.3) { bc = C.cost; bestT = [ty, C.side, C.off]; } }
          [C.shot, C.side, C.off] = bestT; C.last = C.shot; C.ev = next; C.until = now + next.te - t + (C.shot === 'face' || C.shot === 'pov' ? 0.55 : last ? 9 : 1.25); C.slow = !CALM && (last || (R.slow < 5 && dist(next.a, next.v) < 2.6)); if (C.slow) R.slow++; C.cutAt = now;
        } else { const [a, b] = busyPair(), wide = C.last !== 'wide' && C.last !== 'top' && !final && vr() < 0.45; cutTo(wide ? (vr() < 0.72 ? 'wide' : 'top') : vpick(['side', 'close', 'ots', 'low', 'face'].filter(x => x !== C.last)), wide ? null : a, wide ? null : b, 1.7 + vr() * 0.8); C.cutAt = now; }
      }
    } else {
      const f = R.follow && !R.follow.out ? R.follow : null, wide = C.mode === 'wide' || C.mode === 'top', gone = C.a && C.a.out && t - C.a.tDown > 1.2, foeGone = C.b && C.b.out && t - C.b.tDown > 1.2;
      if (C.shot !== C.mode || (f && C.a !== f) || (!wide && (!C.a || gone || foeGone))) { const [a, b] = f ? [f, f.foe || R.live.find(m => m !== f)] : foeGone && !C.a.out ? [C.a, C.a.foe || R.live.find(m => m !== C.a)] : soon ? [next.a, next.v] : busyPair(); cutTo(C.mode, wide ? null : a, wide ? null : b, 1e9); C.slow = false; }
      else if (!wide && C.a.foe && C.b !== C.a.foe && !(C.b && C.b.out)) C.b = C.a.foe;
    }
    frameShot(C.shot, C.a || R.live[0], C.b, O);
    const v = C.b && C.b.out ? C.b : C.a && C.a.out ? C.a : null; if (v && !['wide', 'top', 'pov'].includes(C.shot)) { v.p.hips(v1); const k = smooth((t - v.tDown) / 0.7); O.l = [mix(O.l[0], v1.x, k * 0.7), mix(O.l[1], v1.y + 0.35, k * 0.75), mix(O.l[2], v1.z, k * 0.7)]; O.focus = [mix(O.focus[0], v1.x, k), 0.8, mix(O.focus[2], v1.z, k)]; O.f = mix(O.f, Math.max(O.f, 38), k); }
  }
  const e = C.fresh ? 1 : 1 - Math.exp(-dt * (C.shot === 'pov' ? 16 : C.shot === 'face' || C.shot === 'ots' ? 7 : 4.5)); if (C.fresh) C.cutT = tick; C.fresh = false;
  C.p.lerp(v1.set(...O.p), e); C.l.lerp(v2.set(...O.l), e); C.f += (O.f - C.f) * e; cam.position.copy(C.p); R.shake *= Math.exp(-dt * 7);
  v3.copy(C.l); if (!CALM && !['wide', 'top', 'intro'].includes(C.shot)) { const h = 0.012 + R.shake * 0.05; v3.x += Math.sin(now * 1.7) * h + Math.sin(now * 41) * R.shake * 0.03; v3.y += Math.sin(now * 2.3 + 1) * h + Math.sin(now * 47) * R.shake * 0.04; }
  cam.lookAt(v3); if (Math.abs(cam.fov - C.f) > 0.01) { cam.fov = C.f; cam.updateProjectionMatrix(); }
  lens.focus += (cam.position.distanceTo(v2.set(...O.focus)) - lens.focus) * (e === 1 ? 1 : Math.min(1, dt * 8)); lens.blur = O.blur;
  // the shadow map covers only what the shot needs, so close-ups get crisp shadows
  const span = ['wide', 'top', 'intro'].includes(C.shot) ? R.R0 + 2.5 : 6.5, sc = key.shadow.camera; if (sc.right !== span) { Object.assign(sc, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 60 }); sc.updateProjectionMatrix(); }
  key.target.position.set(span > 7 ? 0 : C.l.x, 0, span > 7 ? 0 : C.l.z); key.position.copy(key.target.position).add(v1.set(6, 15, 7));
}

/* ================= names on screen ================= */
/* Every shot carries names. In a crowd only the people who matter for the shot and the nearest ones get a tag. */
function drawTags() {
  tc.clearRect(0, 0, W, H); const res = R.phase === 'result', wide = ['wide', 'top', 'intro'].includes(C.shot), small = W < 560, t = R.t, cap = small ? (wide ? 8 : 4) : R.n <= 16 ? 16 : wide ? 14 : 7;
  const u = clamp(H / 900, small ? 0.62 : 0.72, 1.6), items = [], placed = [];
  for (const m of men) {
    if (C.shot === 'pov' && m === C.a && R.phase === 'run') continue; if (res && m !== R.winner) continue;
    const star = m === C.a || m === C.b || m === R.winner || m === R.follow; if (star) headOf(m, v1); else v1.set(m.p.x, m.st === 'down' ? 0.5 : 1.5, m.p.z); const d = v1.distanceTo(cam.position); v1.project(cam);
    if (v1.z > 1 || Math.abs(v1.x) > (star ? 1.25 : 1) || Math.abs(v1.y) > (star ? 1.7 : 1.15)) continue;
    items.push({ m, d, star, s: (star ? 1000 : m.out ? (t - m.tDown < 2.5 ? 60 : 8) : 40) - d + (m.tagT === tick - 1 ? 6 : 0) });
  }
  items.sort((a, b) => b.s - a.s); items.length = Math.min(items.length, cap);
  tc.textBaseline = 'middle';
  for (const it of items) {
    const m = it.m; m.tagT = tick; headOf(m, v1); v2.copy(v1).y += 0.27; v2.project(cam); v1.project(cam); it.x = (v2.x + 1) / 2 * W; it.y = (1 - v2.y) / 2 * H;
    const hy = (1 - v1.y) / 2 * H, k = Math.abs(hy - it.y); it.face = { x: (v1.x + 1) / 2 * W - k * 0.45, y: hy - k * 0.9, w: k * 0.9, h: k }; it.k = k; it.fs = Math.round((it.star ? 23 : wide ? (R.n > 40 ? 16 : 19) : clamp(21 - it.d * 0.6, 13, 18)) * u);
  }
  // nobody's tag may cover the faces the shot is about
  if (!wide) for (const it of items) if (it.star && it.k < H * 0.45) placed.push({ ...it.face, own: it.m });
  // someone hidden behind a fighter in the foreground would look mislabelled
  const front = wide ? [] : items.filter(it => it.star && !it.m.out);
  items.sort((a, b) => b.star - a.star || b.y - a.y);
  for (const it of items) {
    if (!it.star && front.some(f => it.d > f.d && Math.abs(it.x - f.x) < f.k * 1.5 && it.y > f.y)) continue;
    const m = it.m, fs = it.fs; tc.font = `700 ${fs}px "Google Sans Flex", system-ui, sans-serif`;
    const txt = cut(m.name, it.star ? 22 : 16), w = tc.measureText(txt).width + fs * 1.3, hh = Math.round(fs * 1.45); let y = it.y - hh - 4; const x = clamp(it.x - w / 2, 4, W - w - 4);
    const free = y => placed.find(b => b.own !== m && x < b.x + b.w + 3 && x + w + 3 > b.x && y < b.y + b.h + 3 && y + hh + 3 > b.y);
    for (let g = 0; g < 14; g++) { const h = free(y); if (!h) break; y = h.y - hh - 3.5; }
    if (y < 4) { if (!it.star) continue; y = 4; for (let g = 0; g < 6; g++) { const h = free(y); if (!h) break; y = h.y + h.h + 3.5; } }      // the people in focus always keep their name on screen
    placed.push({ x, y, w, h: hh });
    const o = m.tag, up = it.y - y, jump = C.fresh || C.cutT === tick || m.tagL !== tick - 1; m.tagL = tick; m.tag = o === undefined || CALM || jump || y <= 4 ? up : o + (up - o) * 0.2; y = Math.max(4, it.y - m.tag);
    if (m.tag > hh * 1.6) { tc.globalCompositeOperation = 'destination-over'; tc.strokeStyle = 'rgba(255,255,255,.7)'; tc.lineWidth = 1.5; tc.beginPath(); tc.moveTo(clamp(it.x, x + 6, x + w - 6), y + hh); tc.lineTo(it.x, it.y); tc.stroke(); tc.globalCompositeOperation = 'source-over'; }
    const gold = R.winner === m, ko = m.out && t - m.tDown < 2.5; tc.globalAlpha = m.out && !ko ? 0.78 : 1;
    tc.fillStyle = gold ? '#e3bd45' : ko ? '#a3271c' : m.out ? '#4a5160' : 'rgba(10,43,80,.93)'; tc.beginPath(); tc.roundRect(x, y, w, hh, 3); tc.fill(); tc.fillStyle = m.color; tc.fillRect(x, y, fs * 0.3, hh); tc.fillStyle = gold ? '#2e2300' : '#fff'; tc.fillText(txt, x + fs * 0.75, y + hh / 2 + 1); tc.globalAlpha = 1;
  }
}

/* ================= standings ================= */
const board = $('#board'); let rowH = 40, showN = 10;
function rowHeight() { const h = board.clientHeight; if (!h) return; rowH = clamp(h / Math.min(R.n, 14), 30, 64); showN = Math.max(1, Math.floor(h / rowH + 0.02)); board.style.setProperty('--rh', rowH + 'px'); if (R.rows) { men.forEach(m => m.rowK = -1); updateBoard(true); } }
function buildBoard() {
  board.className = 'board'; board.scrollTop = 0; board.textContent = '';
  men.forEach(m => { const li = document.createElement('li'); li.innerHTML = '<span class="rk"></span><span class="sw"></span><span class="nm"></span><span class="gp"></span>'; li.style.cssText = `--a:${m.color};--b:${m.color};opacity:0`; li.children[2].textContent = m.name; li.onclick = () => { if (R.phase !== 'run' || m.out) return; R.follow = R.follow === m ? null : m; men.forEach(x => x.row.classList.toggle('follow', x === R.follow)); }; board.append(li); m.row = li; m.rowK = -1; });
  R.rows = true; $('#boardTitle').textContent = 'Masih bertahan'; rowHeight(); updateBoard(true);
}
function updateBoard(force) {
  const full = R.phase === 'result', ord = full ? R.final : [...R.live.slice().sort((a, b) => b.kos - a.kos || a.i - b.i), ...R.elim.slice().reverse()]; R.order = ord;
  ord.forEach((m, i) => {
    const vis = full || i < showN;
    if (m.rowK !== i || force) { m.row.style.transform = `translateY(${(full ? i : Math.min(i, showN)) * rowH}px)`; m.row.style.opacity = vis ? 1 : 0; m.rowK = i; }
    m.row.children[0].textContent = full || m.out ? i + 1 : ''; m.row.classList.toggle('win', full ? i < R.zoneK : R.phase === 'run' && !m.out && R.live.length <= R.zoneK); m.row.classList.toggle('out', m.out && !(full && i < R.zoneK));
    if (vis) m.row.children[3].textContent = full ? (m.out ? num(m.te) : 'Bertahan') : m.out ? 'Gugur' : m.kos ? m.kos + ' KO' : '';
  });
  if (!full) $('#boardTitle').textContent = R.phase === 'run' ? `Bertahan ${R.live.length} dari ${R.n}` : 'Peserta'; $('#more').hidden = full || R.n <= showN; $('#more').textContent = `dan ${R.n - showN} peserta lain`;
}

/* ================= flow ================= */
function say(t) { $('#comm').textContent = t; if (R) R.lastSay = R.t; }
const state = s => { document.body.dataset.state = s; };
let cdTimers = [];
function toGrid() { cdTimers.forEach(clearTimeout); cdTimers = []; $('#cd').hidden = true; $('#winner').hidden = true; $('#clock').textContent = ''; dust.a.fill(0); setupRiot(); C.shot = ''; C.a = C.b = C.ev = null; C.until = 0; C.cutAt = 0; C.slow = false; snd.stopShots(); snd.mix({ ramai: 0.35 }); crowd.hype.value = 0.12; }
function start() {
  if (parseNames().length < 2) return; toGrid(); drawResult(); state('run'); resize(); buildBoard(); snd.on(S.sound); snd.mix({ ramai: 0.5, laga: 0.12 }); say(`${R.n} peserta memasuki arena.`); $('#clock').textContent = '0,0 dtk';
  const cd = $('#cd'), go = () => { cd.hidden = true; R.phase = 'run'; R.clock = 0; updateBoard(true); snd.shot('bel', 0.8); say('Laga dimulai!'); snd.mix({ ramai: 0.35, sorak: 0.35, laga: 0.5 }, 0.5); };
  if (Q.has('cepat')) return go();
  ['3', '2', '1'].forEach((c, i) => cdTimers.push(setTimeout(() => { cd.hidden = true; void cd.offsetWidth; cd.hidden = false; cd.textContent = c; snd.bell(620); }, 600 + i * 850))); cdTimers.push(setTimeout(go, 600 + 3 * 850));
}
function finish() {
  const w = R.final[0], K = R.zoneK, r = R.final[1]; R.phase = 'result'; state('result'); board.classList.add('final'); $('#boardTitle').textContent = 'Lama bertahan (detik)'; updateBoard(true); board.tabIndex = 0; 
  $('#wLabel').textContent = K > 1 ? `Juara 1 dari ${K} pemenang` : `Pemenang dari ${R.n} peserta`; $('#wName').textContent = w.name;
  $('#wSub').textContent = K > 1 ? 'Juga menang: ' + new Intl.ListFormat('id').format(R.final.slice(1, K).map(m => m.name)) : `Menjatuhkan ${r.name} di duel terakhir`;
  $('#winner').hidden = false; $('#btnDrop').textContent = K > 1 ? `Undi lagi tanpa ${K} pemenang` : `Undi lagi tanpa ${cut(w.name, 14)}`; $('#btnDrop').hidden = R.n - K < 2;
  $('#clock').textContent = num(R.D) + ' dtk'; say(`Hasil resmi: ${w.name} menang.`); $('#wName').focus({ preventScroll: true }); snd.mix({ ramai: 0.4, sorak: 0.3 }, 1.8); if (!R.skip) snd.shot('tepuk', 0.7);
}
function toSetup() { state('setup'); toGrid(); say(''); refresh(); }
$('#setup').onsubmit = e => { e.preventDefault(); save(); start(); };
$('#btnAgain').onclick = start; $('#btnEdit').onclick = $('#btnStop').onclick = toSetup;
$('#btnSkip').onclick = () => { if (!R || R.phase === 'result') return; cdTimers.forEach(clearTimeout); $('#cd').hidden = true; snd.stopShots(); R.phase = 'run'; R.skip = true; while (!R.winner || R.t < R.endAt) stepRiot(1 / 30); finish(); C.fresh = true; };
$('#btnDrop').onclick = () => { const gone = new Set(R.final.slice(0, R.zoneK).map(m => m.i)); S.names = parseNames().filter((_, i) => !gone.has(i)).join('\n'); save(); refresh(); start(); };
$('#btnFull').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
$('#btnSound').onclick = () => { S.sound = !S.sound; save(); refresh(); snd.on(S.sound); };
$('#cam').onchange = e => { C.mode = e.target.value; C.until = 0; C.ev = null; C.slow = false; };
let ready = false, rebuild = 0;
function refresh() {
  const list = parseNames(), n = list.length, seen = new Map(); list.forEach(x => seen.set(x.toLowerCase(), (seen.get(x.toLowerCase()) || 0) + 1)); const twice = list.find(x => seen.get(x.toLowerCase()) > 1);
  if ($('#names').value !== S.names) $('#names').value = S.names;
  $('#dur').value = S.duration; $('#durLabel').textContent = S.duration + ' detik'; $('#win').value = S.winners; $('#count').textContent = n + ' peserta';
  const bad = n < 2 ? 'Isi minimal 2 nama.' : n > MAX_N ? `Maksimal ${MAX_N} nama. Hapus ${n - MAX_N} nama.` : '';
  $('#err').textContent = bad || (twice ? `Nama “${twice}” muncul lebih dari sekali. Tambahkan pembeda agar pemenang jelas.` : '');
  $('#btnStart').disabled = !ready || !!bad; $('#btnStart').textContent = ready ? 'Mulai laga' : 'Memuat arena…'; $('#btnSound').textContent = S.sound ? 'Suara: aktif' : 'Suara: mati'; $('#btnSound').setAttribute('aria-pressed', S.sound);
}
$('#names').oninput = e => { S.names = e.target.value; save(); refresh(); clearTimeout(rebuild); rebuild = setTimeout(() => { if (ready && document.body.dataset.state === 'setup') toGrid(); }, 700); };
/* man or woman */
let skOpen = false;
function drawSosok() {
  const ul = $('#sosokList'), seen = new Set(), at = ul.scrollTop; ul.textContent = '';
  for (const n of parseNames().slice(0, MAX_N)) {
    const k = keyOf(n); if (seen.has(k)) continue; seen.add(k); const [g, sure] = guess(n), own = S.sosok[k], now = own || g, li = document.createElement('li'), nm = document.createElement('span'), note = document.createElement('small');
    nm.className = 'sk-n'; nm.textContent = n; note.textContent = own ? 'diatur sendiri' : sure ? 'otomatis dari nama' : 'tak dikenali, diacak'; nm.append(note); li.append(nm);
    for (const [v, label] of [['L', 'Pria'], ['P', 'Wanita']]) { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.setAttribute('aria-pressed', now === v); b.setAttribute('aria-label', `${n}: ${label}`); b.onclick = () => { S.sosok[k] = v; sosokChanged(); $('#sosokList').querySelector(`[aria-label="${CSS.escape(n)}: ${label}"]`)?.focus(); }; li.append(b); }
    ul.append(li);
  }
  ul.scrollTop = at;
}
function sosokChanged() { save(); drawSosok(); clearTimeout(rebuild); rebuild = setTimeout(() => { if (ready && document.body.dataset.state === 'setup') toGrid(); }, 500); }
$('#btnSosok').onclick = () => { skOpen = !skOpen; $('#sosok').hidden = !skOpen; $('#names').hidden = skOpen; $('#btnSosok').setAttribute('aria-expanded', skOpen); $('#btnSosok').textContent = skOpen ? 'Kembali ke daftar nama' : 'Atur sosok pria/wanita'; if (skOpen) drawSosok(); };
document.querySelectorAll('[data-all]').forEach(b => b.onclick = () => { for (const n of parseNames()) if (b.dataset.all) S.sosok[keyOf(n)] = b.dataset.all; else delete S.sosok[keyOf(n)]; sosokChanged(); });
$('#dur').oninput = e => { S.duration = +e.target.value; save(); refresh(); };
$('#win').onchange = e => { S.winners = clamp(Math.round(+e.target.value) || 1, 1, 10); save(); refresh(); };
$('#btnShare').onclick = async e => {
  const b = e.currentTarget, names = parseNames(), g = names.map(n => S.sosok[keyOf(n)] || '-').join(''), url = location.href.split(/[?#]/)[0] + '#n=' + encodeURIComponent(names.join('|')) + (/[LP]/.test(g) ? '&g=' + g : '');
  try { await navigator.clipboard.writeText(url); b.textContent = 'Tautan disalin'; setTimeout(() => b.textContent = 'Salin tautan', 1800); } catch (err) { prompt('Salin tautan ini:', url); }
};

/* ================= loop ================= */
let last = 0, slow = 0, frames = 0, tick = 0, bakes = [], fans = []; const perf = { ms: 0, n: 0 }, frus = new T.Frustum(), pm4 = new T.Matrix4(), ball = new T.Sphere(new T.Vector3(), 1.3);
function speed() {
  if (R.phase !== 'run' || CALM) return 1; const e = R.ev[R.ev.length - 1], s = R.t - e.te; if (s > -0.16 && s < 0.6) return 0.28;      // final blow
  if (C.slow && C.ev) { const k = R.t - C.ev.te; if (k > -0.1 && k < 0.3) return 0.38; } return 1;
}
function frame(now) {
  requestAnimationFrame(frame); if (!R) return; const real = Math.min(0.1, (now - last) / 1000), t0 = performance.now(); last = now; tick++; const wall = Math.min(0.05, real), dt = wall * speed();
  if (R.phase === 'run') { stepRiot(dt); $('#clock').textContent = num(Math.min(R.t, R.D)) + ' dtk'; if (R.t - R.lastBoard > 0.2) { R.lastBoard = R.t; updateBoard(); } if (R.winner && R.t >= R.endAt) finish(); }
  else stepRiot(dt);
  const h = R.phase === 'grid' ? 0.15 : R.winner ? 1 : clamp(0.3 + 0.45 * R.t / R.D + (R.hypeT !== undefined ? 0.45 * Math.exp(-(R.t - R.hypeT) * 0.9) : 0), 0, 1); crowd.hype.value += (h - crowd.hype.value) * Math.min(1, wall * 3); crowd.time.value += wall;
  ring.r.value = R.Rc; ring.hot.value = smooth((R.t / R.D - 0.6) * 3); director(wall);
  cam.updateMatrixWorld(); frus.setFromProjectionMatrix(pm4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  for (const m of men) {
    const star = m === C.a || m === C.b || m === R.winner; if (star && m.p.level !== 'h' && m.p.kit.g.h) { m.p.setLevel('h'); m.hi = R.clock; } else if (!star && R.n > 36 && m.p.level === 'h' && R.clock - m.hi > 6) m.p.setLevel('l'); if (star) m.hi = R.clock;
    ball.center.set(m.p.x, 1, m.p.z); const seen = frus.intersectsSphere(ball), far = R.n > 60 && !star && cam.position.distanceToSquared(ball.center) > 60; m.p.g.visible = seen || Math.hypot(m.p.x - C.l.x, m.p.z - C.l.z) < 7; if (seen && (!far || (m.i + tick) % 2 === 0)) m.p.apply();
    // nobody unrelated may stand inside the lens
    if (!star && R.phase === 'run' && C.shot !== 'pov' && Math.hypot(m.p.x - cam.position.x, m.p.z - cam.position.z) < (m.st === 'down' ? 1 : 0.6) && cam.position.y < 2.2) m.p.g.visible = false;
    m.p.headless(C.shot === 'pov' && m === C.a && R.phase === 'run');
  }
  stepDust(dt); render(gl, scene, cam); drawTags(); perf.ms += performance.now() - t0; perf.n++;
  if (document.visibilityState === 'visible' && real < 0.1) { slow += real; if (++frames === 90) { const avg = slow / 90; perf.fps = 1 / avg; if (avg > 0.026) { if (PR > 0.8) { PR = Math.max(0.75, PR * 0.78); resize(); } else if (gl.shadowMap.enabled && avg > 0.034) { gl.shadowMap.enabled = false; scene.traverse(m => m.material && [].concat(m.material).forEach(x => x.needsUpdate = true)); } } slow = frames = 0; } }
}

refresh(); new ResizeObserver(resize).observe(field); document.fonts?.load('700 20px "Google Sans Flex"').catch(() => {});
(async () => {
  const B = 'assets/', FANS = ['m10', 'f06', 'm17', 'f08', 'b06', 'f05'];
  await Promise.all([loadMoves(B), loadArena(B, scene), ...IDS.map((id, i) => loadKit(B, id, ['h', 'l', ...(FANS.includes(id) ? ['c'] : [])]).then(k => { kits[i] = k; }))]);
  const calm = ['clap', 'look', 'idle', 'clap', 'ang2', 'look'], wild = ['ch2', 'ch6', 'ch1', 'ch4', 'ch6', 'ch5']; fans = FANS.map(id => kits[IDS.indexOf(id)]); bakes = fans.map((k, i) => bakeCrowd(k, calm[i], wild[i]));
  ready = true; toGrid(); refresh(); requestAnimationFrame(frame); if (Q.has('mulai')) start();
  const f = k => `assets/suara/${k}.mp3`, g = k => `../3d/assets/suara/${k}.mp3`, many = (k, c) => Array.from({ length: c }, (_, i) => k + (i + 1)), own = ['bel', ...many('pukul', 10), ...many('erang', 7), ...many('jatuh', 3), ...many('seru', 4)];
  snd.preload({ ramai: [g('ramai'), 9.9], sorak: [g('sorak'), 21], gemuruh: [g('gemuruh'), 16.5], laga: [f('laga'), 18] }, { finis: g('finis'), tepuk: g('tepuk'), ...Object.fromEntries(own.map(k => [k, f(k)])) });
})().catch(e => { console.error(e); $('#err').textContent = 'Arena 3D gagal dimuat. Periksa koneksi, lalu muat ulang halaman.'; });
// test hooks, only with ?uji
if (Q.has('uji')) { window.__perf = perf; window.__riot = () => R; window.__v = () => new T.Vector3(); window.__cam = C; window.__snd = snd.debug; window.__jump = t => { while (R.t < t) stepRiot(1 / 60); C.until = 0; C.ev = null; C.fresh = true; }; }
