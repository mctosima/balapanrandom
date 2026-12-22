// Real recordings (all CC0, see CREDITS.md), layered: loops crossfade with the race, one-shots mark events.
// Shared by both 3D modes: each one passes its own table of files.
let LOOPS = {}, SHOTS = {};      // loops: name -> [url, loop length]; shots: name -> url
const raw = {}, buf = {}, gain = {}, live = new Set();
let ac, master, want = {}, enabled = false;

const get = (u, left = 2) => fetch(u).catch(e => { if (left) return new Promise(r => setTimeout(r, 400)).then(() => get(u, left - 1)); throw e; });
export function preload(loops, shots) { LOOPS = loops; SHOTS = shots; return Promise.all([...Object.keys(LOOPS), ...Object.keys(SHOTS)].map(k => get(LOOPS[k] ? LOOPS[k][0] : SHOTS[k]).then(r => { if (!r.ok) throw new Error(k); return r.arrayBuffer(); }).then(b => { raw[k] = b; if (ac) decode(k); }).catch(() => {}))); }
async function decode(k) {
  if (buf[k] || !raw[k]) return; const b = raw[k]; raw[k] = null;
  try { buf[k] = await ac.decodeAudioData(b); } catch (e) { return; }
  if (!LOOPS[k]) return;
  const s = ac.createBufferSource(), g = gain[k] = ac.createGain(); s.buffer = buf[k]; s.loop = true; s.loopStart = 0.15; s.loopEnd = 0.15 + LOOPS[k][1]; g.gain.value = 0; s.connect(g).connect(master); s.start(0, 0.15 + Math.random() * (LOOPS[k][1] - 1)); apply(0.6);
}
function apply(sec) { for (const k in gain) gain[k].gain.setTargetAtTime(want[k] || 0, ac.currentTime, sec); }
export function on(v) {
  enabled = v;
  try {
    if (v && !ac) { ac = new AudioContext(); const c = ac.createDynamicsCompressor(); c.threshold.value = -14; c.ratio.value = 4; master = ac.createGain(); master.connect(c).connect(ac.destination); [...Object.keys(LOOPS), ...Object.keys(SHOTS)].forEach(decode); }
    if (ac) { if (v) ac.resume(); master.gain.setTargetAtTime(v ? 0.9 : 0, ac.currentTime, 0.05); }
  } catch (e) { ac = null; }
}
export function mix(levels, sec = 0.8) { want = levels; if (ac) apply(sec); }
export function shot(k, vol = 1, delay = 0, { pan = 0, rate = 1 } = {}) {
  if (!ac || !enabled || !buf[k]) return;
  const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = buf[k]; g.gain.value = vol; s.playbackRate.value = rate; s.connect(g);
  if (pan) { const p = ac.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(master); } else g.connect(master);
  s.start(ac.currentTime + delay); const e = { s, g }; live.add(e); s.onended = () => live.delete(e);
}
export function stopShots() { if (ac) for (const { g } of live) g.gain.setTargetAtTime(0, ac.currentTime, 0.15); }
export function bell(f, n = 1) {
  if (!ac || !enabled) return;
  for (let i = 0; i < n; i++) { const t = ac.currentTime + i * 0.11, o = ac.createOscillator(), g = ac.createGain(); o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0.14, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5); o.connect(g).connect(master); o.start(t); o.stop(t + 0.5); }
}
export const debug = () => ({ state: ac && ac.state, dec: Object.keys(buf), g: Object.fromEntries(Object.entries(gain).map(([k, v]) => [k, +v.gain.value.toFixed(2)])) });
