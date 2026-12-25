"use strict";
// Tempo and beat grid from audio: decode to mono PCM, onset strength, then a comb-filter search over tempo and phase.
// Plain signal processing, not a neural model. Works best on music with a steady pulse.
const { run } = require("./ff");
const SR = 11025, HOP = 128, FPS = SR / HOP;

async function decode(file, maxSec = 240) {
  const buf = await run(["-v", "error", "-i", file, "-t", String(maxSec), "-ac", "1", "-ar", String(SR), "-f", "s16le", "-"], { collect: true });
  return new Int16Array(buf.buffer, buf.byteOffset, Math.floor(buf.length / 2));
}

function onset(pcm) {
  const n = Math.floor(pcm.length / HOP), e = new Float32Array(n);
  for (let i = 0; i < n; i++) { // energy of the first difference emphasises hits over sustained notes
    let s = 0; for (let j = i * HOP + 1; j < (i + 1) * HOP; j++) { const d = pcm[j] - pcm[j - 1]; s += d * d; }
    e[i] = Math.log1p(Math.sqrt(s / HOP));
  }
  const f = new Float32Array(n), w = 24; // half-wave-rectified rise above a moving average
  let acc = 0;
  for (let i = 0; i < n; i++) { acc += e[i]; if (i >= w) acc -= e[i - w]; const m = acc / Math.min(i + 1, w); f[i] = Math.max(0, e[i] - m); }
  return f;
}

function analyseFlux(f) {
  const n = f.length;
  if (n < FPS * 6) return null;
  const sum = (p, ph) => { let s = 0; for (let t = ph; t < n; t += p) { const i = Math.round(t); const a = f[i] || 0, b = f[i - 1] || 0, c = f[i + 1] || 0; s += Math.max(a, 0.6 * b, 0.6 * c); } return s; };
  let best = { s: -1 };
  for (let bpm = 70; bpm <= 170; bpm += 0.5) {
    const p = (60 / bpm) * FPS;
    let top = 0, ph0 = 0, cnt = Math.ceil(p);
    for (let k = 0; k < cnt; k += 1) { const s = sum(p, k) / Math.ceil((n - k) / p); if (s > top) { top = s; ph0 = k; } }
    // slight preference for 90..150, where most music (and most cuts) live
    const prior = bpm >= 90 && bpm <= 150 ? 1 : 0.92;
    if (top * prior > best.s) best = { s: top * prior, bpm, ph: ph0 };
  }
  return best;
}

/** @returns {{bpm:number, beat:number, offset:number, duration:number, confidence:number}} beat/offset in seconds */
async function analyseBeats(file) {
  const pcm = await decode(file);
  const duration = pcm.length / SR;
  const f = onset(pcm), b = analyseFlux(f);
  if (!b) return { bpm: 120, beat: 0.5, offset: 0, duration, confidence: 0 };
  const mean = f.reduce((a, x) => a + x, 0) / f.length;
  return { bpm: +b.bpm.toFixed(1), beat: 60 / b.bpm, offset: b.ph / FPS, duration, confidence: +Math.min(1, b.s / (mean * 4 + 1e-6)).toFixed(2) };
}
module.exports = { analyseBeats };
