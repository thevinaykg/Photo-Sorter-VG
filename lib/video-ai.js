"use strict";
// Picks the photos worth showing and where to point the frame. Uses the face detector from the Person feature when its model is installed.
const os = require("os");
const path = require("path");
const { fork } = require("child_process");

class Workers {
  constructor(n) { this.n = n || Math.max(2, Math.min(4, os.cpus().length - 1)); this.ws = []; this.seq = 0; }
  open() {
    this.ws = Array.from({ length: this.n }, () => {
      const w = fork(path.join(__dirname, "video-worker.js"), [], { execPath: process.execPath, env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" }, stdio: ["ignore", "inherit", "inherit", "ipc"] });
      const x = { w, pending: new Map() };
      w.on("message", (m) => { const p = x.pending.get(m.id); if (p) { x.pending.delete(m.id); m.ok ? p.resolve(m.r) : p.reject(new Error(m.error)); } });
      w.on("exit", () => { x.pending.forEach((p) => p.reject(new Error("image worker stopped"))); x.pending.clear(); });
      return x;
    });
  }
  close() { this.ws.forEach((x) => { x.w.removeAllListeners("exit"); x.w.kill(); }); this.ws = []; }
  ask(x, msg) { return new Promise((resolve, reject) => { const id = ++this.seq; x.pending.set(id, { resolve, reject }); x.w.send({ ...msg, id }); }); }
  /** run fn(item, ask) for every item, n at a time */
  async map(items, mk, onDone = () => {}) {
    const out = new Array(items.length); let next = 0, done = 0;
    await Promise.all(this.ws.map(async (x) => {
      while (next < items.length) { const i = next++; try { out[i] = await this.ask(x, mk(items[i], i)); } catch (e) { out[i] = { error: e.message }; } onDone(++done); }
    }));
    return out;
  }
}

const ham = (a, b) => { let d = 0; for (let k = 0; k < 2; k++) { let v = (a[k] ^ b[k]) >>> 0; while (v) { d += v & 1; v >>>= 1; } } return d; };

/** @param faceRecs optional records from FacePool, aligned with items */
function focusOf(rec) {
  if (!rec || !rec.f || !rec.f.length) return null;
  let sx = 0, sy = 0, sw = 0;
  for (const f of rec.f) { if (f.sc < 0.6) continue; const a = f.b[2] * f.b[3]; sx += (f.b[0] + f.b[2] / 2) * a; sy += (f.b[1] + f.b[3] / 2) * a; sw += a; }
  return sw ? [sx / sw, sy / sw] : null;
}

function score(m, rec) {
  if (!m || m.error) return -9;
  let s = Math.log1p(m.sharp) * 1.2;
  if (m.luma < 45) s -= (45 - m.luma) / 18; if (m.luma > 215) s -= (m.luma - 215) / 15;
  const faces = rec && rec.f ? rec.f.filter((f) => f.sc >= 0.6 && f.px >= 40) : [];
  if (faces.length) s += 1 + Math.min(1, Math.max(...faces.map((f) => f.px)) / 200);
  return s;
}

/**
 * Chooses `count` photos. Near-copies collapse to the best one, then the timeline is cut into `count` equal parts and the best photo of each part wins,
 * so the video covers the whole story instead of one busy afternoon. Returns indexes into `items`, in time order.
 */
function selectBest(items, metrics, faceRecs, count) {
  const idx = items.map((_, i) => i).filter((i) => metrics[i] && !metrics[i].error).sort((a, b) => items[a].date - items[b].date);
  const sc = (i) => score(metrics[i], faceRecs && faceRecs[i]);
  const keep = [], dropped = new Set();
  for (let a = 0; a < idx.length; a++) {
    const i = idx[a]; if (dropped.has(i)) continue;
    let best = i;
    for (let b = a + 1; b < idx.length && b < a + 12; b++) {
      const j = idx[b]; if (items[j].date - items[i].date > 20 * 60e3) break;
      if (!dropped.has(j) && ham(metrics[i].dh, metrics[j].dh) <= 8) { if (sc(j) > sc(best)) { dropped.add(best); best = j; } else dropped.add(j); }
    }
    if (!dropped.has(best)) keep.push(best);
  }
  const kept = keep.filter((v, k, arr) => arr.indexOf(v) === k && !dropped.has(v)).sort((a, b) => items[a].date - items[b].date);
  const trimmed = kept.length ? kept : idx;
  if (trimmed.length <= count) return { picked: trimmed, nearCopies: idx.length - trimmed.length };
  const picked = [];
  for (let k = 0; k < count; k++) {
    const lo = Math.floor((k * trimmed.length) / count), hi = Math.max(lo + 1, Math.floor(((k + 1) * trimmed.length) / count));
    picked.push(trimmed.slice(lo, hi).reduce((p, c) => (sc(c) > sc(p) ? c : p)));
  }
  return { picked, nearCopies: idx.length - trimmed.length };
}
module.exports = { Workers, selectBest, focusOf, score };
