// Sonido sintetizado con WebAudio: efectos (sfx) y música (sintetizador y percusión).
import { rand } from "./utils.js";

// =============================================================================
// 3. SONIDO (WebAudio, sin archivos externos)
// =============================================================================
let actx = null, noiseBuf = null;
// Estado del sonido que cambian otros módulos (botón 🔊 / tecla M)
export const audioState = { muted: false };
export function audio() {
  if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
  if (actx.state === "suspended") actx.resume();
  return actx;
}
export function tone(freq, dur = 0.08, type = "sine", vol = 0.12, slideTo = 0, delay = 0) {
  if (audioState.muted) return;
  const a = audio(); if (!a) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
}
// Ruido filtrado (cortes, explosiones, globos)
function noise(dur = 0.15, vol = 0.2, freq = 1500, filterType = "bandpass", q = 1) {
  if (audioState.muted) return;
  const a = audio(); if (!a) return;
  if (!noiseBuf) {
    noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t = a.currentTime;
  const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  src.buffer = noiseBuf; f.type = filterType; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(a.destination);
  src.start(t, Math.random() * 0.5, dur + 0.05);
}
export const sfx = {
  hit:   (chain) => tone(320 + Math.min(chain, 8) * 60, 0.09, "triangle", 0.14),
  catch: () => { tone(520, 0.07, "square", 0.06); tone(780, 0.1, "square", 0.06, 0, 0.06); },
  throw: () => tone(300, 0.18, "sawtooth", 0.05, 900),
  miss:  () => tone(180, 0.25, "sine", 0.12, 70),
  pass:  () => { tone(660, 0.08, "triangle", 0.1); tone(990, 0.12, "triangle", 0.1, 0, 0.07); },
  bubble: () => { tone(rand(900, 1400), 0.06, "sine", 0.08, 2200); noise(0.05, 0.12, 4000, "highpass"); },
  smash: () => { noise(0.3, 0.35, 700, "lowpass"); tone(140, 0.2, "triangle", 0.12, 60); },
  heart: () => { tone(660, 0.1, "sine", 0.1); tone(880, 0.1, "sine", 0.1, 0, 0.09); tone(1320, 0.15, "sine", 0.1, 0, 0.18); },
  step:  () => tone(rand(180, 230), 0.04, "triangle", 0.06),
  win:   () => [784, 988, 1175].forEach((f, i) => tone(f, 0.14, "square", 0.06, 0, i * 0.09)),
  roll:  () => noise(1.1, 0.22, 260, "lowpass"),
  pins:  () => { noise(0.45, 0.4, 2600, "bandpass", 0.7); tone(1200, 0.08, "triangle", 0.06); tone(900, 0.1, "triangle", 0.05, 0, 0.05); },
  bump:  () => tone(300, 0.08, "square", 0.05, 200),
  slice: (combo) => { noise(0.12, 0.25, 3000 + Math.min(combo, 6) * 400, "highpass"); tone(600 + Math.min(combo, 6) * 90, 0.08, "triangle", 0.06); },
  boom:  () => { noise(0.6, 0.5, 400, "lowpass"); tone(90, 0.5, "sine", 0.25, 40); },
  pop:   () => { noise(0.08, 0.35, 1800, "bandpass", 0.8); tone(900, 0.05, "square", 0.04, 300); },
  wrong: () => tone(220, 0.22, "square", 0.07, 140),
  beep:  (hi) => tone(hi ? 880 : 440, 0.15, "square", 0.07),
  end:   () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.2, "triangle", 0.1, 0, i * 0.12)),
};

let musicGain = null;
function musicCtx() {
  const a = audio();
  if (!a) return null;
  if (!musicGain) { musicGain = a.createGain(); musicGain.gain.value = 0.7; musicGain.connect(a.destination); }
  return a;
}
export function synth(freq, dur, type, vol, delay, slideTo = 0, filter = 0) {
  if (audioState.muted) return;
  const a = musicCtx(); if (!a) return;
  const t = a.currentTime + delay, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node = o;
  if (filter) { const f = a.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = filter; o.connect(f); node = f; }
  node.connect(g).connect(musicGain); o.start(t); o.stop(t + dur + 0.02);
}
export function drum(dur, vol, freq, type, delay) {
  if (audioState.muted) return;
  const a = musicCtx(); if (!a) return;
  if (!noiseBuf) { noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const t = a.currentTime + delay, s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  s.buffer = noiseBuf; f.type = type; f.frequency.value = freq;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(musicGain); s.start(t, Math.random() * 0.5, dur + 0.05);
}
