// The hall: concrete floor with a shrinking ring of light, crowd barriers, stepped stands and a lighting truss.
import * as T from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { crowdMesh, crowd } from './people.js';
const vr = Math.random, A = {}; export const ring = { r: { value: 8 }, t: { value: 0 }, hot: { value: 0 } };
let world = null;

export async function loadArena(base, scene) {
  const t = new T.TextureLoader(), [hdr, bg, fl, fn] = await Promise.all([new HDRLoader().loadAsync(base + 'aula.hdr'), t.loadAsync(base + 'aula.jpg'), t.loadAsync(base + 'lantai.jpg'), t.loadAsync(base + 'lantai-n.jpg')]);
  hdr.mapping = bg.mapping = T.EquirectangularReflectionMapping; bg.colorSpace = fl.colorSpace = T.SRGBColorSpace; for (const x of [fl, fn]) { x.wrapS = x.wrapT = T.RepeatWrapping; x.anisotropy = 8; }
  scene.environment = hdr; scene.environmentIntensity = 0.42; scene.background = bg; scene.backgroundIntensity = 0.3; scene.backgroundBlurriness = 0.015; Object.assign(A, { fl, fn });
}
function sign(text, bg, fg, w = 1024, h = 128) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, w, h); x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `800 ${h * 0.6}px "Google Sans Flex", system-ui, sans-serif`; x.fillText(text, w / 2, h * 0.54, w * 0.92);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t;
}
export function buildArena(scene, R0, names, kits, bakes, seats) {
  if (world) { world.removeFromParent(); world.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); [].concat(o.material || []).forEach(m => { if (m.userData.own) m.map?.dispose(); m.dispose(); }); }); }
  world = new T.Group(); scene.add(world); const Rb = R0 + 3.1;
  // floor
  const fg = new T.CircleGeometry(Rb + 40, 96); fg.rotateX(-Math.PI / 2); const P = fg.attributes.position, U = fg.attributes.uv; for (let i = 0; i < P.count; i++) U.setXY(i, P.getX(i) / 3.4, P.getZ(i) / 3.4);
  const fm = new T.MeshStandardMaterial({ map: A.fl, normalMap: A.fn, normalScale: new T.Vector2(0.7, 0.7), roughness: 0.62, color: '#a9adb3' });
  fm.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uR: ring.r, uHot: ring.hot }); s.vertexShader = 'varying vec3 vW;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;');
    s.fragmentShader = 'varying vec3 vW;uniform float uR,uHot;\n' + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      float rr=length(vW.xz), od=rr-uR, w=fwidth(rr)+.004; vec3 far=texture2D(map,vMapUv*.13).rgb; diffuseColor.rgb*=.65+far.g*.9;
      float outz=smoothstep(0.,.05,od); diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.62,.36,.33),outz);`)
      .replace('#include <emissivemap_fragment>', `float ln=1.-smoothstep(.045,.045+w,abs(od)); totalEmissiveRadiance+=mix(vec3(1.,.62,.13),vec3(1.,.2,.08),uHot)*(ln*2.6+exp(-abs(od)*5.)*.16);`);
  };
  const floor = new T.Mesh(fg, fm); floor.receiveShadow = true; world.add(floor);

  // barriers with boards
  const steel = new T.MeshStandardMaterial({ color: '#8d949b', roughness: 0.38, metalness: 0.75 }), dark = new T.MeshStandardMaterial({ color: '#1b1e23', roughness: 0.85 }), M = new T.Matrix4(), q = new T.Quaternion(), one = new T.Vector3(1, 1, 1), up = new T.Vector3(0, 1, 0);
  for (const y of [1.08, 0.2]) { const g = new T.TorusGeometry(Rb, 0.028, 8, 160); g.rotateX(Math.PI / 2); const m = new T.Mesh(g, steel); m.position.y = y; world.add(m); }
  const nb = Math.round(Rb * 6.283 / 0.16), bars = new T.InstancedMesh(new T.CylinderGeometry(0.011, 0.011, 0.88, 5), steel, nb); for (let i = 0; i < nb; i++) { const a = i / nb * 6.283; M.setPosition(Math.cos(a) * Rb, 0.64, Math.sin(a) * Rb); bars.setMatrixAt(i, M); } world.add(bars);
  const seg = Math.max(8, Math.round(Rb * 6.283 / 3.6)), cheer = names.slice().sort(() => vr() - 0.5);
  for (let i = 0; i < seg; i++) {
    const own = i % 3 === 1, blue = i % 3 === 0, t = sign(own ? 'Ayo ' + cheer[(i / 3 | 0) % cheer.length].slice(0, 16) : blue ? 'Riot Clash' : 'Undian Acak', own ? '#efede6' : blue ? '#0a2b50' : '#005ea3', own ? '#0a2b50' : blue ? '#e3bd45' : '#ffffff', 768, 128);
    const m = new T.MeshStandardMaterial({ map: t, roughness: 0.7, side: T.DoubleSide, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.1 }); m.userData.own = 1; const b = new T.Mesh(new T.CylinderGeometry(Rb - 0.05, Rb - 0.05, 0.52, 10, 1, true, i / seg * 6.283, 6.283 / seg * 0.9), m); t.wrapS = T.RepeatWrapping; t.repeat.x = -1; b.position.y = 0.62; world.add(b);
  }
  // stands and spectators
  const rows = 8, depth = 0.95, spots = kits.map(() => []); let total = 0; for (let r = 0; r < rows; r++) total += (Rb + 0.75 + r * depth) * 6.283 / 0.62; const keep = Math.min(0.93, seats / total);
  for (let r = 0; r < rows; r++) {
    const ri = Rb + 0.3 + r * depth, y = Math.max(0, r - 1) * 0.42; if (r > 1) { const g = new T.CylinderGeometry(ri, ri, 0.42, 96, 1, true); const m = new T.Mesh(g, dark); m.position.y = y - 0.21; m.material.side = T.DoubleSide; world.add(m); const d = new T.RingGeometry(ri, ri + depth, 96); d.rotateX(-Math.PI / 2); const k = new T.Mesh(d, dark); k.position.y = y; k.receiveShadow = true; world.add(k); }
    const rad = ri + 0.45, n = Math.floor(rad * 6.283 / 0.62); for (let i = 0; i < n; i++) if (vr() < keep) { const a = (i + (r % 2) * 0.5 + (vr() - 0.5) * 0.3) / n * 6.283, k = Math.floor(vr() * kits.length), x = Math.cos(a) * rad, z = Math.sin(a) * rad, s = 0.94 + vr() * 0.1, l = 0.62 + vr() * 0.5; spots[k].push({ x, y, z, s, yaw: Math.atan2(-x, -z) + (vr() - 0.5) * 0.5, c: new T.Color(l, l * (0.92 + vr() * 0.12), l * (0.88 + vr() * 0.2)) }); }
  }
  kits.forEach((k, i) => spots[i].length && world.add(crowdMesh(k, bakes[i], spots[i])));
  // truss, lamps and light shafts
  const Ht = Math.max(8.5, R0 * 0.75 + 4), Rt = R0 * 0.8 + 1.5; for (const [r, y] of [[Rt, Ht], [Rt, Ht + 0.55], [Rt + 0.5, Ht]]) { const g = new T.TorusGeometry(r, 0.04, 6, 90); g.rotateX(Math.PI / 2); const m = new T.Mesh(g, dark); m.position.y = y; world.add(m); }
  const nl = 14, can = new T.InstancedMesh(new T.CylinderGeometry(0.17, 0.22, 0.5, 14), dark, nl), lens = new T.InstancedMesh(new T.CircleGeometry(0.19, 18), new T.MeshBasicMaterial({ color: new T.Color(9, 8.4, 7.2) }), nl), cone = new T.ConeGeometry(1.7, Ht, 28, 1, true); cone.translate(0, -Ht / 2, 0);
  const cm = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, vertexShader: 'varying float h;varying vec3 n,v;void main(){h=uv.y;vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.);n=normalize(normalMatrix*mat3(instanceMatrix)*normal);v=normalize(-p.xyz);gl_Position=projectionMatrix*p;}', fragmentShader: 'varying float h;varying vec3 n,v;void main(){float e=pow(clamp(abs(dot(n,v)),0.001,1.),2.2);gl_FragColor=vec4(vec3(1.,.93,.8)*e*pow(max(h,0.),1.6)*.085,1.);}' }), beams = new T.InstancedMesh(cone, cm, nl);
  for (let i = 0; i < nl; i++) { const a = i / nl * 6.283, p = new T.Vector3(Math.cos(a) * Rt, Ht - 0.35, Math.sin(a) * Rt), tgt = new T.Vector3(Math.cos(a + 0.5) * R0 * 0.25, 0, Math.sin(a + 0.5) * R0 * 0.25), d = p.clone().sub(tgt).normalize(); q.setFromUnitVectors(up, d); M.compose(p, q, one); can.setMatrixAt(i, M); beams.setMatrixAt(i, M); const q2 = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, 1), d.clone().negate()); M.compose(p.clone().addScaledVector(d, -0.27), q2, one); lens.setMatrixAt(i, M); }
  beams.frustumCulled = false; world.add(can, lens, beams); world.userData = { Rb, Ht }; return world.userData;
}
export { crowd };
