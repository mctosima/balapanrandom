// Jockey: a CC0 mannequin dressed in racing silks. Riding posture is solved every frame with
// inverse kinematics, so the seat, stirrups and hands always follow the horse and the head stays
// clear of the neck. The fall mixes a ballistic tumble with recorded lie-down / get-up motion.
import * as T from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

const RS = 0.9;                                             // jockeys are small
const mix = (a, b, u) => a + (b - a) * u, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), smooth = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const q1 = new T.Quaternion(), q2 = new T.Quaternion(), q3 = new T.Quaternion(), vA = new T.Vector3(), vB = new T.Vector3(), vC = new T.Vector3(), vD = new T.Vector3(), vE = new T.Vector3(), vF = new T.Vector3(), UP = new T.Vector3(0, 1, 0);
const N = { hips: 'DEF-hips', s1: 'DEF-spine001', s2: 'DEF-spine002', s3: 'DEF-spine003', neck: 'DEF-neck', head: 'DEF-head' };
for (const s of ['L', 'R']) Object.assign(N, { ['ua' + s]: 'DEF-upper_arm' + s, ['fa' + s]: 'DEF-forearm' + s, ['ha' + s]: 'DEF-hand' + s, ['th' + s]: 'DEF-thigh' + s, ['sh' + s]: 'DEF-shin' + s, ['fo' + s]: 'DEF-foot' + s, ['to' + s]: 'DEF-toe' + s });
const partOf = n => /head|neck/.test(n) ? 3 : /shin|foot|toe/.test(n) ? 4 : /thigh|hips/.test(n) ? 2 : /upper_arm|forearm/.test(n) ? 1 : /spine|shoulder/.test(n) ? 0 : 5;

const P = {};                                               // prepared templates
const std = (color, roughness = 0.75, extra) => new T.MeshStandardMaterial({ color, roughness, ...extra });

export function prepareRider(gltf) {
  P.gltf = gltf; const root = gltf.scene; root.updateMatrixWorld(true);
  const hb = new T.Box3();
  root.traverse(m => {
    if (!m.isSkinnedMesh) return;
    const g = m.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, ix = g.index, names = m.skeleton.bones.map(b => b.name), tri = [[], [], [], [], [], []];
    const part = i => { let b = 0, w = -1; for (let k = 0; k < 4; k++) { const x = sw.getComponent(i, k); if (x > w) { w = x; b = si.getComponent(i, k); } } return partOf(names[b]); };
    for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i), p = part(a); tri[p].push(a, ix.getX(i + 1), ix.getX(i + 2)); if (p === 3) { m.getVertexPosition(a, vA); hb.expandByPoint(vA.applyMatrix4(m.matrixWorld)); } }
    g.clearGroups(); let at = 0; const all = []; tri.forEach((t, k) => { if (t.length) { g.addGroup(at, t.length, k); at += t.length; for (const x of t) all.push(x); } }); g.setIndex(all);
  });
  // helmet, peak and goggles, fixed to the head bone
  const head = root.getObjectByName(N.head), c = hb.getCenter(new T.Vector3()), top = hb.max.y, r = Math.max(hb.max.x - hb.min.x, 0.17) * 0.5 + 0.03, hy = top - r * 0.95, dz = (hb.max.z - hb.min.z) / 2;
  const put = (geo, name, x, y, z) => { const m = new T.Mesh(geo, std('#fff')); m.name = name; m.position.set(x, y, z); root.add(m); m.updateMatrixWorld(true); head.attach(m); };
  const cap = new T.SphereGeometry(r, 20, 12, 0, 6.2832, 0, 1.72); cap.scale(1, 1.08, 1.16); put(cap, 'Cap', c.x, hy, c.z - 0.005);
  const peak = new T.CylinderGeometry(r * 0.92, r * 0.92, 0.014, 18, 1, false, -1.25, 2.5); peak.scale(1, 1, 1.25); peak.rotateX(0.2); put(peak, 'Cap', c.x, hy + 0.012, c.z + r * 0.62);
  const gog = new T.CylinderGeometry(r * 0.93, r * 0.9, 0.034, 18, 1, true, -0.95, 1.9); gog.scale(1, 1, 1.12); put(gog, 'Goggles', c.x, hy - 0.035, c.z + 0.012);
  P.rest = {}; for (const k in N) { const b = root.getObjectByName(N[k]); P.rest[k] = { q: b.quaternion.clone(), p: b.position.clone() }; }
  P.fixed = { skin: std('#a56f4c', 0.6), white: std('#eeece6'), boot: std('#17130f', 0.35), glove: std('#1d1d20', 0.8), goggles: std('#54422f', 0.15, { side: T.DoubleSide }), saddle: std('#2a1810', 0.5) };
}

/* Saddle cloth draped over the horse's actual back, fixed to its spine bone. */
export function prepareTack(horse, others) {
  const mx = new T.AnimationMixer(horse.scene); mx.clipAction(T.AnimationClip.findByName(horse.animations, 'Idle')).play(); mx.setTime(0); horse.scene.updateMatrixWorld(true);
  const at = n => horse.scene.getObjectByName(n).getWorldPosition(new T.Vector3()), spine = at('Spine'), chest = at('Chest'), foreleg = at('Front_Upper_L');
  const zs = foreleg.z - 0.42, pts = [];
  horse.scene.traverse(m => { if (!m.isSkinnedMesh || m.material.name !== 'Coat') return; const n = m.geometry.attributes.position.count; for (let i = 0; i < n; i++) { m.getVertexPosition(i, vA); vA.applyMatrix4(m.matrixWorld); if (Math.abs(vA.z - zs) < 0.45 && vA.y > 0.8) pts.push(vA.clone()); } });
  const cy = 1.12, NU = 9, NV = 21, AM = 1.55, rad = [];
  const sample = (z, a) => { let best = 0; for (let w = 1; w < 4 && !best; w++) for (const p of pts) if (Math.abs(p.z - z) < 0.05 * w) { const b = Math.atan2(p.x, p.y - cy); if (Math.abs(b - a) < 0.13 * w) best = Math.max(best, Math.hypot(p.x, p.y - cy)); } return best || 0.3; };
  for (let u = 0; u < NU; u++) { rad.push([]); for (let v = 0; v < NV; v++) rad[u].push(sample(zs + (u / (NU - 1) - 0.5) * 0.6, (v / (NV - 1) * 2 - 1) * AM)); }
  const drape = (len, am, lift, uv) => {
    const pos = [], uvs = [], idx = [], nu = NU, nv = NV;
    for (let u = 0; u < nu; u++) for (let v = 0; v < nv; v++) {
      const fu = (u / (nu - 1) - 0.5) * len / 0.6 + 0.5, a = (v / (nv - 1) * 2 - 1) * am, fv = (a / AM + 1) / 2, i = clamp(fu * (nu - 1), 0, nu - 1.001), j = clamp(fv * (nv - 1), 0, nv - 1.001), i0 = i | 0, j0 = j | 0;
      const r = mix(mix(rad[i0][j0], rad[i0 + 1][j0], i - i0), mix(rad[i0][j0 + 1], rad[i0 + 1][j0 + 1], i - i0), j - j0) + lift(u / (nu - 1), v / (nv - 1));
      pos.push(Math.sin(a) * r, cy + Math.cos(a) * r, zs + (fu - 0.5) * 0.6); uvs.push(...uv(u / (nu - 1), v / (nv - 1)));
      if (u < nu - 1 && v < nv - 1) { const k = u * nv + v; idx.push(k, k + 1, k + nv, k + 1, k + nv + 1, k + nv); }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
  };
  // the number reads upright from both sides
  const cloth = drape(0.56, 1.42, () => 0.036, (u, v) => v > 0.5 ? [1 - u, (1 - v) * 2.1] : [u, v * 2.1]), seat = drape(0.4, 0.95, (u, v) => 0.05 + 0.05 * Math.pow(Math.abs(u * 2 - 1), 3) * (1 - Math.abs(v * 2 - 1)), (u, v) => [u, v]);
  const mid = rad[NU >> 1][NV >> 1]; P.seat = new T.Vector3(0, cy + mid + 0.04, zs); P.seatBone = 'Spine';
  for (const h of [horse, ...others]) {
    if (h !== horse) { const m2 = new T.AnimationMixer(h.scene); m2.clipAction(T.AnimationClip.findByName(h.animations, 'Idle')).play(); m2.setTime(0); h.scene.updateMatrixWorld(true); }
    const bone = h.scene.getObjectByName(P.seatBone);
    for (const [g, n] of [[cloth, 'Cloth'], [seat, 'Saddle']]) { const m = new T.Mesh(g, std('#fff', 0.9, { side: T.DoubleSide })); m.name = n; h.scene.add(m); m.updateMatrixWorld(true); bone.attach(m); }
    P.seatLocal = bone.worldToLocal(P.seat.clone());
  }
  return { spine, chest, foreleg, seat: P.seat };
}

const mats = new Map(); const colored = (k, c, r) => { const key = k + c; if (!mats.has(key)) mats.set(key, std(c, r)); return mats.get(key); };
function numberCloth(num, bg, fg) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, 128, 128); x.fillStyle = fg; x.font = `800 ${num > 99 ? 56 : 78}px "Google Sans Flex", system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(num, 64, 58);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return new T.MeshStandardMaterial({ map: t, roughness: 0.9, side: T.DoubleSide });
}

export class Rider {
  constructor(horseBody, a, b, num, shadows) {
    this.root = cloneSkinned(P.gltf.scene); this.root.scale.setScalar(RS); this.b = {}; for (const k in N) this.b[k] = this.root.getObjectByName(N[k]);
    const F = P.fixed, set = [colored('s', a), colored('v', b), F.white, F.skin, F.boot, F.glove];
    this.root.traverse(m => { if (!m.isMesh) return; m.material = m.isSkinnedMesh ? set : m.name.startsWith('Cap') ? colored('c', b, 0.35) : F.goggles; m.castShadow = shadows; m.frustumCulled = false; });
    const L = new T.Color(a).getHSL({}).l; this.cloth = numberCloth(num, a, L > 0.42 ? '#101418' : '#ffffff');
    horseBody.traverse(m => { if (m.name === 'Cloth') m.material = this.cloth; else if (m.name === 'Saddle') m.material = F.saddle; });
    this.seat = horseBody.getObjectByName(P.seatBone);
    this.mode = 'ride';
  }
  dispose() { this.cloth.map.dispose(); this.cloth.dispose(); this.root.removeFromParent(); }
  reset() { for (const k in N) { this.b[k].quaternion.copy(P.rest[k].q); this.b[k].position.copy(P.rest[k].p); } }
  /* rotate a bone by a world-space rotation */
  turn(bone, qw) { bone.parent.getWorldQuaternion(q2); q3.copy(q2).invert().multiply(qw).multiply(q2); bone.quaternion.premultiply(q3); }
  aim(bone, end, target) { vD.setFromMatrixPosition(bone.matrixWorld); vE.setFromMatrixPosition(end.matrixWorld).sub(vD).normalize(); vF.copy(target).sub(vD).normalize(); this.turn(bone, q1.setFromUnitVectors(vE, vF)); bone.updateMatrixWorld(true); }
  aimDir(bone, end, dir) { this.aim(bone, end, vB.setFromMatrixPosition(bone.matrixWorld).add(dir)); }
  limb(up, lo, end, target, pole) {
    const a = vA.setFromMatrixPosition(up.matrixWorld).clone(), k = new T.Vector3().setFromMatrixPosition(lo.matrixWorld), e = new T.Vector3().setFromMatrixPosition(end.matrixWorld);
    const l1 = a.distanceTo(k), l2 = k.distanceTo(e), dir = target.clone().sub(a), d = clamp(dir.length(), 0.05, (l1 + l2) * 0.998); dir.normalize();
    const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), perp = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
    this.aim(up, lo, a.clone().addScaledVector(dir, x).addScaledVector(perp, h)); this.aim(lo, end, a.addScaledVector(dir, d));
  }
  hipsTo(p) { this.root.updateWorldMatrix(true, true); vC.setFromMatrixPosition(this.b.hips.matrixWorld); vB.copy(p).sub(vC); if (this.root.parent) this.root.parent.getWorldQuaternion(q2).invert(), vB.applyQuaternion(q2); this.root.position.add(vB); this.root.updateMatrixWorld(true); }

  /* go: 0 sitting upright at a walk, 1 crouched over the withers at a gallop; ph: stride phase */
  ride(group, go, ph, cheer) {
    const b = this.b, wave = Math.sin(ph * 6.2832), pitch = mix(0.12, 1.3, go) + 0.05 * wave * go;
    this.reset();
    const Q = group.getWorldQuaternion(new T.Quaternion()), dir = (x, y, z) => new T.Vector3(x, y, z).applyQuaternion(Q), side = dir(1, 0, 0);
    const S = P.seatLocal.clone().applyMatrix4(this.seat.matrixWorld), pt = (x, y, z) => dir(x, y, z).add(S);
    this.root.rotation.set(pitch * 0.72, 0, 0); this.root.updateWorldMatrix(true, true);
    for (const k of ['s1', 's2', 's3']) { this.turn(b[k], q1.setFromAxisAngle(side, pitch * 0.13)); b[k].updateMatrixWorld(true); }
    this.turn(b.neck, q1.setFromAxisAngle(side, -pitch * 0.42)); b.neck.updateMatrixWorld(true); this.turn(b.head, q1.setFromAxisAngle(side, -pitch * 0.42)); b.head.updateMatrixWorld(true);
    this.hipsTo(pt(0, mix(0.1, 0.27 + 0.03 * wave, go), mix(-0.06, -0.24, go)));
    for (const [s, m] of [['L', 1], ['R', -1]]) {
      this.limb(b['th' + s], b['sh' + s], b['fo' + s], pt(m * 0.37, mix(-0.62, -0.36, go), mix(0.06, -0.08, go)), dir(m * 0.6, 0.2, 1));
      this.aimDir(b['fo' + s], b['to' + s], dir(m * 0.12, -0.22, 1));
      if (cheer && s === 'R') { this.limb(b.uaR, b.faR, b.haR, pt(-0.36 - 0.05 * Math.sin(cheer * 7), 1.32 + 0.03 * Math.sin(cheer * 9), 0.1), dir(-1, 0, 0.2)); continue; }
      this.limb(b['ua' + s], b['fa' + s], b['ha' + s], pt(m * 0.09, mix(0.2, 0.16, go), mix(0.4, 0.6 + 0.07 * wave, go)), dir(m * 0.8, -0.8, -0.3));
    }
  }

  /* read a recorded clip straight onto the bones (a mixer skips values it thinks are unchanged) */
  clip(name, t, w = 1) {
    this.tr ??= {}; const c = T.AnimationClip.findByName(P.gltf.animations, name);
    const list = this.tr[name] ??= c.tracks.map(tk => { const [n, prop] = tk.name.split('.'); return { b: this.root.getObjectByName(n), prop, f: tk.createInterpolant() }; }).filter(x => x.b && x.prop !== 'scale' && x.b.name.startsWith('DEF'));
    for (const x of list) { const v = x.f.evaluate(clamp(t, 0, c.duration)); if (x.prop === 'quaternion') { q3.fromArray(v); w < 1 ? x.b.quaternion.slerp(q3, w) : x.b.quaternion.copy(q3); } else { vC.fromArray(v); x.b.position.lerp(vC, w); } }
    return c.duration;
  }

  /* thrown clear, tumbles, lies for a moment, then gets up unhurt. s: seconds since leaving the saddle */
  throwOff(scene, v) { scene.attach(this.root); this.mode = 'fall'; this.snap = {}; for (const k in N) this.snap[k] = this.b[k].quaternion.clone(); this.p0 = new T.Vector3().setFromMatrixPosition(this.b.hips.matrixWorld); this.v = v.clone(); this.tl = (v.y + Math.sqrt(v.y * v.y + 2 * 9.8 * (this.p0.y - 0.3))) / 9.8; this.yaw = Math.PI / 2 + 0.25; }
  at(s, out) { const f = Math.min(s, this.tl), g = Math.max(0, s - this.tl), slide = 0.42 * (1 - Math.exp(-g / 0.42)); return out.set(this.p0.x + this.v.x * (f + slide * 0.8), Math.max(0.3, this.p0.y + this.v.y * f - 4.9 * f * f) + (g > 0 && g < 0.34 ? 0.16 * Math.sin(g / 0.34 * Math.PI) : 0), this.p0.z + this.v.z * (f + slide)); }
  fall(s) {
    const b = this.b, lie = smooth((s - this.tl - 0.25) / 0.6), end = this.tl + 1.15, up = clamp((s - 2.3) / 1.9, 0, 1), stand = smooth((up - 0.88) / 0.12);
    const spin = 0.9 + (Math.PI * 2 - 0.9) * (1 - Math.pow(1 - clamp(s / end, 0, 1), 1.8));
    this.reset(); this.root.rotation.set(0, 0, 0); q1.setFromAxisAngle(UP, this.yaw); q2.setFromAxisAngle(vA.set(1, 0, 0), spin); this.root.quaternion.copy(q1).multiply(q2);
    if (lie < 1) {
      this.root.updateWorldMatrix(true, true); const Q = this.root.getWorldQuaternion(new T.Quaternion()), dir = (x, y, z) => new T.Vector3(x, y, z).applyQuaternion(Q), fl = Math.sin(s * 13) * 0.35, side = dir(1, 0, 0);
      for (const k of ['s1', 's2', 's3', 'neck']) { this.turn(b[k], q1.setFromAxisAngle(side, 0.24)); b[k].updateMatrixWorld(true); }
      for (const [x, m] of [['L', 1], ['R', -1]]) { this.aimDir(b['th' + x], b['sh' + x], dir(m * 0.35, -0.55 + fl * m * 0.6, 0.8)); this.aimDir(b['sh' + x], b['fo' + x], dir(m * 0.1, -0.85, -0.5 - fl * m)); this.aimDir(b['ua' + x], b['fa' + x], dir(m * 0.75, 0.1 + fl * m, 0.6)); this.aimDir(b['fa' + x], b['ha' + x], dir(m * 0.1, 0.55, 0.75)); }
      const k0 = smooth(s / 0.18); if (k0 < 1) for (const k in N) b[k].quaternion.slerpQuaternions(this.snap[k], b[k].quaternion.clone(), k0);
    }
    if (lie > 0) {
      const tuck = {}; for (const k in N) tuck[k] = b[k].quaternion.clone();
      this.clip('Death01', 2.4 * (1 - smooth(up))); if (stand) this.clip('Idle_Loop', s % 2.5, stand);
      if (lie < 1) for (const k in N) b[k].quaternion.slerpQuaternions(tuck[k], b[k].quaternion.clone(), lie);
    }
    // while tumbling the hips follow the flight path; once lying, the recorded motion sets the height
    const p = this.at(s, new T.Vector3()); this.root.updateWorldMatrix(true, true); const hy = vC.setFromMatrixPosition(b.hips.matrixWorld).y - this.root.position.y;
    if (!this.lay) this.lay = null; p.y = mix(p.y, hy, lie); this.hipsTo(p);
    if (lie >= 1) { if (!this.lay) this.lay = this.root.position.clone(); this.root.position.copy(this.lay); this.root.position.y = 0; }
  }
}
