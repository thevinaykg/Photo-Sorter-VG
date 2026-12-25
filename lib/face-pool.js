"use strict";
// Runs face analysis on several worker threads and remembers results on disk, so the same photo is never analysed twice.
const fs = require("fs");
const fsp = fs.promises;
const os = require("os");
const path = require("path");
const { fork } = require("child_process");

const CACHE = "faces-v3.jsonl";
const keyOf = (p) => `${p.path}|${p.size}|${p.mtime}`;

function spawnWorker() { // Electron's own binary, run as plain Node: native libraries (sharp, onnxruntime) load normally there
  return fork(path.join(__dirname, "face-worker.js"), [], { execPath: process.execPath, env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" }, stdio: ["ignore", "inherit", "inherit", "ipc"] });
}

/** Cuts one face out of a photo as a small picture */
async function faceThumb(file, b) {
  const w = spawnWorker();
  try { return await new Promise((resolve, reject) => { w.on("message", (m) => (m.type === "error" ? reject(new Error(m.message)) : resolve(m.data))); w.on("error", reject); w.send({ type: "thumb", id: 1, path: file, b }); }); }
  finally { w.kill(); }
}

class FacePool {
  constructor({ modelDir, dataDir, workers }) {
    this.modelDir = modelDir; this.dataDir = dataDir;
    this.n = workers || Math.max(2, Math.min(4, os.cpus().length - 1));
    this.cache = null;
  }
  async loadCache() {
    if (this.cache) return this.cache; this.cache = new Map();
    try { for (const line of (await fsp.readFile(path.join(this.dataDir, CACHE), "utf8")).split("\n")) { if (!line) continue; try { const r = JSON.parse(line); this.cache.set(r.k, r); } catch { /* torn line */ } } } catch { /* no cache yet */ }
    return this.cache;
  }
  async open() {
    const ws = Array.from({ length: this.n }, () => ({ w: spawnWorker(), pending: new Map(), seq: 0 }));
    await Promise.all(ws.map((x) => new Promise((resolve, reject) => {
      x.w.on("message", (m) => {
        if (m.type === "ready") return resolve();
        const p = x.pending.get(m.id); if (!p) return;
        x.pending.delete(m.id); m.type === "error" ? p.reject(new Error(m.message)) : p.resolve(m);
      });
      x.w.on("error", reject);
      x.w.on("exit", (code) => { const e = new Error("The face engine stopped unexpectedly (code " + code + ")."); reject(e); x.pending.forEach((p) => p.reject(e)); x.pending.clear(); });
      x.w.send({ type: "init", dir: this.modelDir });
    })));
    this.ws = ws;
  }
  ask(x, file) { return new Promise((resolve, reject) => { const id = ++x.seq; x.pending.set(id, { resolve, reject }); x.w.send({ type: "analyse", id, path: file }); }); }
  close() { (this.ws || []).forEach((x) => { x.w.removeAllListeners("exit"); x.w.kill(); }); this.ws = null; }

  /** @param {{path:string,size:number,mtime:number}[]} photos  @returns records in the same order */
  async analyse(photos, onProgress = () => {}) {
    const cache = await this.loadCache();
    const out = new Array(photos.length), todo = []; let done = 0;
    photos.forEach((p, i) => { const c = cache.get(keyOf(p)); if (c) { out[i] = c; done++; } else todo.push(i); });
    onProgress({ done, total: photos.length, cached: done });
    if (todo.length) {
      await this.open();
      try {
        let next = 0, fresh = [];
        await Promise.all(this.ws.map(async (x) => {
          while (next < todo.length) {
            const i = todo[next++], p = photos[i], k = keyOf(p);
            try { const r = await this.ask(x, p.path); const rec = { k, W: r.W, H: r.H, f: r.f }; out[i] = rec; cache.set(k, rec); fresh.push(rec); }
            catch (e) { out[i] = { k, W: 0, H: 0, f: [], err: String(e.message || e) }; }   // unreadable photo: not cached, treated as having no faces
            if (++done % 4 === 0 || done === photos.length) onProgress({ done, total: photos.length, cached: photos.length - todo.length });
            if (fresh.length >= 200) { const batch = fresh; fresh = []; await fsp.appendFile(path.join(this.dataDir, CACHE), batch.map((r) => JSON.stringify(r)).join("\n") + "\n"); }
          }
        }));
        if (fresh.length) await fsp.appendFile(path.join(this.dataDir, CACHE), fresh.map((r) => JSON.stringify(r)).join("\n") + "\n");
      } finally { this.close(); }
    }
    return out;
  }
}
module.exports = { FacePool, faceThumb };
