"use strict";
// Walks a folder, reads each photo's date and finds exact duplicates. Originals are only read.
const fs = require("fs");
const fsp = fs.promises;
const path = require("path");
const crypto = require("crypto");
const exifr = require("exifr");
const { resolvePlaces } = require("./geo");

const IMG = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".tif", ".tiff", ".avif"]);
const HEIC = new Set([".heic", ".heif"]); // read for dates, but Chromium cannot draw them
const VIDEO = new Set([".mp4", ".mov", ".m4v", ".avi", ".mkv", ".3gp"]);

async function* walk(dir, skip, state) {
  let entries;
  try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { state.unreadable++; return; }
  for (const e of entries) {
    if (e.name.startsWith(".") || e.name === "$RECYCLE.BIN" || e.name === "System Volume Information") continue;
    const full = path.join(dir, e.name);
    if (skip && isInside(full, skip)) continue;
    if (e.isDirectory()) yield* walk(full, skip, state);
    else if (e.isFile()) yield full;
  }
}
function isInside(child, parent) {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } }));
}

async function readDate(file, mtimeMs) {
  try {
    const t = await exifr.parse(file, { pick: ["DateTimeOriginal", "CreateDate", "ModifyDate", "ExifImageWidth", "ExifImageHeight", "GPSLatitude", "GPSLongitude", "GPSLatitudeRef", "GPSLongitudeRef"], gps: true, reviveValues: true });
    const lat = t && typeof t.latitude === "number" ? t.latitude : undefined, lon = t && typeof t.longitude === "number" ? t.longitude : undefined;
    const w = t && t.ExifImageWidth, h = t && t.ExifImageHeight; // lets the UI ask the decoder for a small copy straight away
    const d = t && (t.DateTimeOriginal || t.CreateDate || t.ModifyDate);
    if (d instanceof Date && !isNaN(d) && d.getFullYear() > 1970) return { ms: d.getTime(), exif: true, w, h, lat, lon };
    return { ms: mtimeMs, exif: false, w, h, lat, lon };
  } catch { /* no EXIF, fall back to the file date */ }
  return { ms: mtimeMs, exif: false };
}

function sha1(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash("sha1");
    fs.createReadStream(file).on("data", c => h.update(c)).on("end", () => resolve(h.digest("hex"))).on("error", reject);
  });
}

/** @param {{root:string, exclude?:string, onProgress?:(p:{phase:string,done:number,total:number})=>void, isCancelled?:()=>boolean}} o */
async function scanFolder({ root, exclude, quick = false, onProgress = () => {}, isCancelled = () => false }) {
  const state = { unreadable: 0 };
  const files = [];
  let videos = 0, heic = 0;
  for await (const f of walk(root, exclude, state)) {
    if (isCancelled()) throw new Error("cancelled");
    const ext = path.extname(f).toLowerCase();
    if (IMG.has(ext) || HEIC.has(ext)) files.push({ path: f, ext, heic: HEIC.has(ext) });
    else if (VIDEO.has(ext)) videos++;
    if (files.length % 200 === 0) onProgress({ phase: "list", done: files.length, total: 0 });
  }
  onProgress({ phase: "list", done: files.length, total: files.length });
  let done = 0;
  await pool(files, 16, async (f) => {
    if (isCancelled()) return;
    try {
      const st = await fsp.stat(f.path);
      f.size = st.size; f.mtime = st.mtimeMs;
      const d = await readDate(f.path, st.mtimeMs);
      f.date = d.ms; f.exif = d.exif; f.w = d.w; f.h = d.h; f.lat = d.lat; f.lon = d.lon;
    } catch { f.bad = true; }
    if (f.heic) heic++;
    if (++done % 25 === 0 || done === files.length) onProgress({ phase: "read", done, total: files.length });
  });
  if (isCancelled()) throw new Error("cancelled");
  const ok = files.filter(f => !f.bad);

  // Exact duplicates: only files of identical size are hashed in full.
  const bySize = new Map();
  ok.forEach(f => (bySize.get(f.size) || bySize.set(f.size, []).get(f.size)).push(f));
  const cand = quick ? [] : [...bySize.values()].filter(g => g.length > 1).flat();
  let hd = 0;
  await pool(cand, 4, async (f) => {
    if (isCancelled()) return;
    try { f.hash = await sha1(f.path); } catch { /* unreadable, treated as unique */ }
    if (++hd % 10 === 0 || hd === cand.length) onProgress({ phase: "dupes", done: hd, total: cand.length });
  });
  const seen = new Map();
  ok.sort((a, b) => a.date - b.date || a.path.localeCompare(b.path));
  for (const f of ok) {
    if (!f.hash) continue;
    const k = f.size + ":" + f.hash;
    if (seen.has(k)) f.dupeOf = seen.get(k); else seen.set(k, f.path);
  }
  const items = ok.map((f, id) => {
    const d = new Date(f.date);
    return { id, path: f.path, name: path.basename(f.path), size: f.size, mtime: f.mtime, w: f.w, h: f.h, date: f.date, exif: f.exif, year: d.getFullYear(), month: d.getMonth(),
      heic: f.heic, lat: f.lat, lon: f.lon, dupe: !!f.dupeOf, dupeOf: f.dupeOf || null };
  });
  let places = { withGps: 0, guessed: 0, none: items.length };
  try { places = await resolvePlaces(items); } catch { /* place lookup is optional */ }
  items.forEach(it => { delete it.lat; delete it.lon; });
  return { items, places, videos, heic, unreadable: state.unreadable };
}

/** Dates and places for photos picked one by one (used by the Video Maker). */
async function describeFiles(paths) {
  const items = [];
  for (const p of paths) {
    try {
      const st = await fsp.stat(p), d = await readDate(p, st.mtimeMs), dt = new Date(d.ms);
      items.push({ path: p, name: path.basename(p), size: st.size, mtime: st.mtimeMs, w: d.w, h: d.h, date: d.ms, exif: d.exif, year: dt.getFullYear(), month: dt.getMonth(), lat: d.lat, lon: d.lon });
    } catch { /* unreadable */ }
  }
  try { await resolvePlaces(items); } catch { /* optional */ }
  items.forEach(it => { delete it.lat; delete it.lon; });
  return items;
}

module.exports = { scanFolder, describeFiles, isInside };
