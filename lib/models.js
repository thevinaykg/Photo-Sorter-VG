"use strict";
// Downloads the two face models once. They live inside InsightFace's release zip, so we read just the two files we need with
// HTTP range requests (about 165 MB instead of the whole 276 MB), then check their SHA-256.
const fs = require("fs");
const fsp = fs.promises;
const path = require("path");
const zlib = require("zlib");
const crypto = require("crypto");
const { Readable } = require("stream");
const { pipeline } = require("stream/promises");

const ZIP = "https://github.com/deepinsight/insightface/releases/download/v0.7/buffalo_m.zip";
const FILES = [
  { name: "det_2.5g.onnx", sha256: "041f73f47371333d1d17a6fee6c8ab4e6aecabefe398ff32cca4e2d5eaee0af9", size: 3292009 },
  { name: "w600k_r50.onnx", sha256: "4c06341c33c2ca1f86781dab0e829f88ad5b64be9fba56e56bc9ebdefc619e43", size: 174383860 },
];

async function sha256(file) { const h = crypto.createHash("sha256"); await pipeline(fs.createReadStream(file), h); return h.digest("hex"); }

async function modelsReady(dir) {
  for (const f of FILES) { try { if ((await fsp.stat(path.join(dir, f.name))).size !== f.size) return false; } catch { return false; } }
  return true;
}

async function range(url, a, b) { // inclusive byte range
  const r = await fetch(url, { headers: { Range: `bytes=${a}-${b}` }, redirect: "follow" });
  if (r.status !== 206) throw new Error(`The download server didn't accept a partial request (HTTP ${r.status}).`);
  return r;
}

async function centralDirectory(url) {
  const probe = await range(url, 0, 0);               // learns the file length (some servers refuse "last N bytes" requests)
  const total = Number(/\/(\d+)$/.exec(probe.headers.get("content-range") || "")[1]); await probe.arrayBuffer();
  const head = await range(url, Math.max(0, total - 131072), total - 1);
  const tail = Buffer.from(await head.arrayBuffer());
  let e = tail.length - 22; while (e >= 0 && tail.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error("Unexpected archive layout.");
  const count = tail.readUInt16LE(e + 10), size = tail.readUInt32LE(e + 12), off = tail.readUInt32LE(e + 16);
  const base = total - tail.length;               // file offset of tail[0]
  let buf = tail, from = off - base;
  if (from < 0) { const r = await range(url, off, off + size - 1); buf = Buffer.from(await r.arrayBuffer()); from = 0; }
  const out = new Map(); let p = from;
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("Corrupt archive directory.");
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), lho = buf.readUInt32LE(p + 42);
    out.set(buf.toString("utf8", p + 46, p + 46 + nlen).split("/").pop(), { method, csize, lho });
    p += 46 + nlen + xlen + clen;
  }
  return out;
}

/** @param {(p:{pct:number,text:string})=>void} onProgress */
async function ensureModels(dir, onProgress = () => {}) {
  if (await modelsReady(dir)) return dir;
  await fsp.mkdir(dir, { recursive: true });
  onProgress({ pct: 0, text: "Preparing the face model download…" });
  const entries = await centralDirectory(ZIP);
  const totalBytes = FILES.reduce((a, f) => a + entries.get(f.name).csize, 0); let got = 0;
  for (const f of FILES) {
    const dest = path.join(dir, f.name);
    try { if ((await fsp.stat(dest)).size === f.size) continue; } catch { /* needs download */ }
    const en = entries.get(f.name); if (!en || en.method !== 8) throw new Error("The model archive has an unexpected layout.");
    const lh = Buffer.from(await (await range(ZIP, en.lho, en.lho + 29)).arrayBuffer());
    const start = en.lho + 30 + lh.readUInt16LE(26) + lh.readUInt16LE(28);
    const res = await range(ZIP, start, start + en.csize - 1);
    const tmp = dest + ".part";
    const counter = new (require("stream").Transform)({ transform(c, _e, cb) { got += c.length; onProgress({ pct: got / totalBytes * 100, text: "Downloading the face model (once)…" }); cb(null, c); } });
    await pipeline(Readable.fromWeb(res.body), counter, zlib.createInflateRaw(), fs.createWriteStream(tmp));
    if ((await sha256(tmp)) !== f.sha256) { await fsp.unlink(tmp).catch(() => {}); throw new Error(`The downloaded ${f.name} failed its integrity check.`); }
    await fsp.rename(tmp, dest);
  }
  onProgress({ pct: 100, text: "Face model ready." });
  return dir;
}

module.exports = { ensureModels, modelsReady, FILES };
