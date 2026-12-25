"use strict";
// On-device analysis. Nothing here sends a photo anywhere:
//  - scenes: CLIP (zero-shot) running in a worker. The model file (~90 MB) is downloaded once and cached.
//  - people: Human (face detection + face descriptors) running in this window, with models bundled in the app.
(function () {
  const SCENE_LABELS = [
    ["Landscapes", "a photo of a landscape with mountains, hills, forest or countryside"],
    ["Beaches & water", "a photo of a beach, the sea, a lake or a river"],
    ["Food & drink", "a photo of food or a drink on a table"],
    ["City & buildings", "a photo of city streets or buildings"],
    ["Pets & animals", "a photo of a pet, a dog, a cat or an animal"],
    ["Night", "a photo taken at night in the dark"],
    ["Portraits & selfies", "a close-up portrait or selfie of a person"],
    ["Groups & events", "a photo of a group of people at a party or an event"],
    ["Screenshots & documents", "a screenshot, or a photo of a document, text or a receipt"],
    ["Home & indoors", "a photo of the inside of a room at home"],
    ["Vehicles", "a photo of a car, bike, train or airplane"],
    ["Flowers & plants", "a photo of flowers, plants or a garden"],
  ];
  const MIN_FOLDER = (n) => Math.max(3, Math.round(n * 0.015)); // smaller scene groups are folded into "Other"
  const userError = (m, cause) => Object.assign(new Error(m), { userMessage: m, cause });

  async function decodeMid(it, size, cover) {
    const bmp = await createImageBitmap(it.mid);
    try {
      if (!size) return bmp.width ? await createImageBitmap(it.mid) : null;
      const c = new OffscreenCanvas(size, size), g = c.getContext("2d"), m = Math.min(bmp.width, bmp.height);
      g.drawImage(bmp, (bmp.width - m) / 2, (bmp.height - m) / 2, m, m, 0, 0, size, size);
      return g.getImageData(0, 0, size, size);
    } finally { bmp.close(); }
  }

  /* ---------- scenes ---------- */
  let worker, ready;
  function startWorker(onModel) {
    if (worker) return ready;
    worker = new Worker("app://local/renderer/clip-worker.js", { type: "module" });
    ready = new Promise((resolve, reject) => {
      worker.onmessage = (e) => {
        const m = e.data;
        if (m.type === "ready") resolve();
        else if (m.type === "progress") onModel && onModel(m);
        else if (m.type === "error" && m.id == null) { worker.terminate(); worker = null; reject(userError(m.offline ? "Couldn’t download the scene model. Check your internet connection and try again. This is only needed once." : "The scene model failed to start: " + m.message)); }
      };
      worker.onerror = (e) => { worker = null; reject(userError("The scene model failed to start: " + (e.message || "unknown error"))); };
      worker.postMessage({ type: "init", labels: SCENE_LABELS });
    });
    return ready;
  }
  async function scene(items, cb) {
    cb({ phase: "model", text: "Loading the scene model…", pct: 0 });
    await startWorker((m) => cb({ phase: "model", text: m.pct >= 100 ? "Loading the scene model…" : "Downloading the scene model (once)…", pct: m.pct }));
    const pending = new Map();
    worker.onmessage = (e) => {
      const m = e.data; const p = pending.get(m.id); if (!p) return;
      pending.delete(m.id); m.type === "error" ? p.reject(new Error(m.message)) : p.resolve(m);
    };
    let done = 0; const idx = items.map((_, i) => i); let next = 0;
    const lanes = Array.from({ length: 3 }, async () => {
      while (next < idx.length) {
        const i = next++, it = items[i];
        try {
          const img = await decodeMid(it, 224);
          const res = await new Promise((resolve, reject) => {
            pending.set(i, { resolve, reject });
            // keep at most a few images in flight so decoding never races far ahead of the model
            worker.postMessage({ type: "classify", id: i, w: 224, h: 224, data: img.data.buffer }, [img.data.buffer]);
          });
          it.scene = res.score >= 0.3 ? res.label : "Other"; it.sceneScore = res.score;
        } catch (e) { it.scene = "Other"; }
        cb({ phase: "run", done: ++done, total: items.length });
      }
    });
    await Promise.all(lanes);
    const counts = new Map(); items.forEach((it) => counts.set(it.scene, (counts.get(it.scene) || 0) + 1));
    const min = MIN_FOLDER(items.length);
    items.forEach((it) => { if (it.scene !== "Other" && counts.get(it.scene) < min) it.scene = "Other"; });
  }

/* ---------- people: fast face analysis + a saved identity store ---------- */
const SIM = 0.5;        // same-person threshold on Human's 0..1 similarity (higher = stricter)
const MIN_PHOTOS = 3;   // a new unknown face needs this many photos to become a person
const MAX_EX = 12;      // exemplar faces kept per person
const api = window.sorter;

// Same maths as Human's match.similarity, on Float32Arrays
function sim(a, b) {
  let sum = 0; for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; sum += d * d; }
  const dist = Math.round(2500 * sum) / 100; if (dist === 0) return 1;
  return Math.max(0, Math.min(1, (1 - Math.sqrt(dist) / 100 - 0.2) / 0.6));
}
const toB64 = (q) => { const u = new Uint8Array(q.buffer, q.byteOffset, q.length); let s = ""; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); };
const fromB64 = (b, scale) => { const s = atob(b), f = new Float32Array(s.length); for (let i = 0; i < s.length; i++) f[i] = ((s.charCodeAt(i) << 24) >> 24) * scale; return f; };
const fromQ = (q, scale) => { const f = new Float32Array(q.length); for (let i = 0; i < q.length; i++) f[i] = q[i] * scale; return f; };
const toEx = (f) => { let m = 0; for (const v of f) m = Math.max(m, Math.abs(v)); const s = m / 127 || 1, q = new Int8Array(f.length); for (let i = 0; i < f.length; i++) q[i] = Math.round(f[i] / s); return { s, q: toB64(q), f }; };

function farthestFirst(vecs, k, startIdx = 0) { // picks k varied faces so a few exemplars cover looks, ages, angles
  if (vecs.length <= k) return vecs.slice();
  const out = [vecs[startIdx]], d = vecs.map((v) => 1 - sim(v, vecs[startIdx]));
  while (out.length < k) { let bi = 0; d.forEach((x, i) => { if (x > d[bi]) bi = i; }); out.push(vecs[bi]); vecs.forEach((v, i) => { d[i] = Math.min(d[i], 1 - sim(v, vecs[bi])); }); }
  return out;
}

const DB = { nextNum: 1, people: [], loaded: false };
let saveT;
async function loadPeople() {
  if (DB.loaded) return DB;
  try { const t = await api.storeRead("people.json"); if (t) { const j = JSON.parse(t); DB.nextNum = j.nextNum || 1; DB.people = j.people || []; } } catch (e) { console.warn("people.json unreadable", e); }
  DB.people.forEach((p) => p.exemplars.forEach((e) => { e.f = fromB64(e.q, e.s); }));
  DB.loaded = true; return DB;
}
function savePeople() {
  clearTimeout(saveT);
  saveT = setTimeout(() => api.storeWrite("people.json", JSON.stringify({ v: 1, nextNum: DB.nextNum, people: DB.people.map((p) => ({ ...p, exemplars: p.exemplars.map(({ s, q }) => ({ s, q })) })) })), 300);
}
const label = (p) => p.name || `Person ${p.num}`;

// Per-photo face results are cached on disk, so sorting the same photos again skips the slow part.
const CACHE = "faces-v2.jsonl";
const photoURL = (p) => "app://local/photo?p=" + encodeURIComponent(p);
let cache, pending = [];
async function loadCache() {
  if (cache) return cache; cache = new Map();
  try { const t = await api.storeRead(CACHE); if (t) for (const line of t.split("\n")) { if (!line) continue; try { const r = JSON.parse(line); cache.set(r.k, r); } catch { /* skip a torn line */ } } } catch { /* no cache yet */ }
  return cache;
}
async function flushCache() { if (!pending.length) return; const t = pending.map((r) => JSON.stringify(r)).join("\n") + "\n"; pending = []; await api.storeAppend(CACHE, t); }
const keyOf = (it) => `${it.path}|${it.size}|${it.mtime}`;

// A pool of workers, each with its own copy of the face models
async function openPool(cb) {
  const n = Math.max(2, Math.min(6, Math.round((navigator.hardwareConcurrency || 4) * 0.6)));
  cb({ phase: "model", text: "Starting the face models…", pct: null });
  const ws = Array.from({ length: n }, () => ({ w: new Worker("app://local/renderer/face-worker.js", { type: "module" }), pending: new Map(), seq: 0 }));
  await Promise.all(ws.map((x) => new Promise((resolve, reject) => {
    x.w.onmessage = (e) => { const m = e.data;
      if (m.type === "ready") resolve();
      else if (m.type === "result" || m.type === "error") { const p = x.pending.get(m.id); if (p) { x.pending.delete(m.id); m.type === "error" ? p.reject(new Error(m.message)) : p.resolve(m); } else if (m.type === "error") reject(userError("The face model couldn’t start: " + m.message)); } };
    x.w.onerror = (e) => reject(userError("The face model couldn’t start: " + (e.message || "unknown error")));
    x.w.postMessage({ type: "init" });
  })));
  const ask = (x, j) => new Promise((resolve, reject) => { const id = ++x.seq; x.pending.set(id, { resolve, reject }); x.w.postMessage({ type: "analyse", id, url: j.url, w: j.w, h: j.h }); });
  return {
    size: n,
    async run(jobs, onDone) { // jobs: [{url, w, h}] -> results in same order (null on failure)
      const out = new Array(jobs.length).fill(null); let next = 0;
      await Promise.all(ws.map(async (x) => { while (next < jobs.length) { const i = next++; try { out[i] = await ask(x, jobs[i]); } catch (e) { console.warn("face analysis failed", e); } onDone(i); } }));
      return out;
    },
    close() { ws.forEach((x) => x.w.terminate()); },
  };
}

async function faceThumb(url, b) {
  const resp = await fetch(url), blob = await resp.blob();
  const bmp = await createImageBitmap(blob), W = bmp.width, H = bmp.height;
  try {
    const x = b[0] * W, y = b[1] * H, w = b[2] * W, h = b[3] * H, side = Math.min(Math.max(w, h) * 1.5, Math.max(W, H));
    const sx = Math.max(0, Math.min(W - Math.min(side, W), x + w / 2 - side / 2)), sy = Math.max(0, Math.min(H - Math.min(side, H), y + h / 2 - side / 2));
    const c = new OffscreenCanvas(80, 80); c.getContext("2d").drawImage(bmp, sx, sy, Math.min(side, W - sx), Math.min(side, H - sy), 0, 0, 80, 80);
    const tb = await c.convertToBlob({ type: "image/jpeg", quality: 0.8 });
    return await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(tb); });
  } finally { bmp.close(); }
}

async function people(items, cb) {
  await Promise.all([loadPeople(), loadCache()]);
  const res = new Map(), todo = []; let done = 0;
  for (const it of items) { const c = cache.get(keyOf(it)); if (c) { res.set(it, c); done++; } else todo.push(it); }
  cb({ phase: "run", done, total: items.length, cached: done });
  if (todo.length) {
    const pool = await openPool(cb);
    try {
      const out = await pool.run(todo.map((it) => ({ url: photoURL(it.path), w: it.w, h: it.h })), () => { if (++done % 4 === 0 || done === items.length) cb({ phase: "run", done, total: items.length }); });
      out.forEach((r, i) => {
        if (!r) return;
        const rec = { k: keyOf(todo[i]), W: r.W, H: r.H, f: r.faces.map((f) => ({ b: f.b, s: f.s, q: toB64(f.q) })) };
        cache.set(rec.k, rec); pending.push(rec); res.set(todo[i], rec);
      });
      await flushCache();
    } finally { pool.close(); }
  }
  cb({ phase: "run", done: items.length, total: items.length });

  // ---- decide who is who ----
  DB.people.forEach((p) => { p.last = 0; p.addedNow = 0; });
  const prim = [];
  for (const it of items) {
    it.person = "No faces"; it.personId = null;
    const rec = res.get(it); if (!rec || !rec.f.length) continue;
    const f = rec.f.slice().sort((a, b) => b.b[2] * b.b[3] - a.b[2] * a.b[3])[0];
    prim.push({ it, e: f._e || (f._e = fromB64(f.q, f.s)), b: f.b, area: f.b[2] * f.b[3] });
  }
  const unknown = []; let known = 0;
  for (const p of prim) {
    let best = null, bs = 0;
    for (const person of DB.people) for (const ex of person.exemplars) { const s = sim(p.e, ex.f); if (s > bs) { bs = s; best = person; } }
    if (best && bs >= SIM) {
      p.it.person = label(best); p.it.personId = best.id; best.last++; known++;
      if (bs < 0.8 && best.exemplars.length < MAX_EX && best.addedNow < 4) { best.exemplars.push(toEx(p.e)); best.addedNow++; } // learns new looks over time
    } else unknown.push(p);
  }
  unknown.sort((a, b) => b.area - a.area);
  let cl = [];
  for (const p of unknown) {
    let best = null, bs = 0; for (const c of cl) { const s = sim(p.e, c.c); if (s > bs) { bs = s; best = c; } }
    if (best && bs >= SIM) { for (let i = 0; i < best.c.length; i++) best.c[i] = (best.c[i] * best.m.length + p.e[i]) / (best.m.length + 1); best.m.push(p); }
    else cl.push({ c: Float32Array.from(p.e), m: [p] });
  }
  for (let i = 0; i < cl.length; i++) for (let j = cl.length - 1; j > i; j--) if (sim(cl[i].c, cl[j].c) >= 0.62) { cl[i].m.push(...cl[j].m); cl.splice(j, 1); }
  let created = 0;
  cl.sort((a, b) => b.m.length - a.m.length);
  for (const c of cl) {
    if (c.m.length < MIN_PHOTOS) { c.m.forEach((p) => { p.it.person = "Other faces"; }); continue; }
    const embs = c.m.map((p) => p.e), start = embs.reduce((bi, e, i) => (sim(e, c.c) > sim(embs[bi], c.c) ? i : bi), 0);
    const person = { id: "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), num: DB.nextNum++, name: null, thumb: null, last: c.m.length, addedNow: 0,
      exemplars: farthestFirst(embs, 8, start).map(toEx) };
    const rep = c.m.slice().sort((a, b) => b.area - a.area)[0];
    try { person.thumb = await faceThumb(photoURL(rep.it.path), rep.b); } catch { /* no thumbnail */ }
    DB.people.push(person); created++;
    c.m.forEach((p) => { p.it.person = label(person); p.it.personId = person.id; });
  }
  savePeople();
  return { known, created };
}

/** Teach the app a person from a handful of photos. Returns the saved person. */
async function learnPerson(name, paths, cb) {
  await loadPeople();
  const pool = await openPool(cb);
  let results; try { let d = 0; results = await pool.run(paths.map((p) => ({ url: photoURL(p) })), () => cb({ phase: "run", done: ++d, total: paths.length })); } finally { pool.close(); }
  const faces = []; // the biggest face of every photo
  results.forEach((r, i) => { if (r && r.faces.length) { const f = r.faces.slice().sort((a, b) => b.b[2] * b.b[3] - a.b[2] * a.b[3])[0]; faces.push({ e: fromQ(f.q, f.s), b: f.b, path: paths[i], area: f.b[2] * f.b[3] }); } });
  if (!faces.length) throw userError("No clear face was found in those photos. Try photos where the face is bigger or better lit.");
  // keep the faces that agree with each other (drops photos where someone else is the main face)
  const med = faces.reduce((bi, f, i) => { const t = faces.reduce((a, g) => a + sim(f.e, g.e), 0); return t > bi.t ? { i, t } : bi; }, { i: 0, t: -1 }).i;
  const good = faces.filter((f) => sim(f.e, faces[med].e) >= 0.4), dropped = paths.length - good.length;
  const existing = (() => { let best = null, bs = 0; for (const p of DB.people) for (const ex of p.exemplars) for (const g of good) { const s = sim(g.e, ex.f); if (s > bs) { bs = s; best = p; } } return bs >= 0.6 ? best : null; })();
  const exs = farthestFirst(good.map((g) => g.e), 10, Math.max(0, good.indexOf(faces[med]))).map(toEx);
  const rep = good.slice().sort((a, b) => b.area - a.area)[0];
  if (existing) {
    existing.exemplars = farthestFirst([...existing.exemplars.map((e) => e.f), ...exs.map((e) => e.f)], MAX_EX).map(toEx);
    if (name) existing.name = name; savePeople();
    return { person: existing, merged: true, used: good.length, dropped };
  }
  const person = { id: "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), num: DB.nextNum++, name: name || null, thumb: await faceThumb(photoURL(rep.path), rep.b).catch(() => null), last: 0, addedNow: 0, exemplars: exs };
  DB.people.push(person); savePeople();
  return { person, merged: false, used: good.length, dropped };
}

const People = {
  load: loadPeople, label,
  list: () => DB.people,
  rename(id, name) { const p = DB.people.find((x) => x.id === id); if (p) { p.name = (name || "").trim() || null; savePeople(); } },
  remove(id) { DB.people = DB.people.filter((p) => p.id !== id); savePeople(); },
  merge(ids) { // folds every listed person into the first one
    const ps = ids.map((id) => DB.people.find((p) => p.id === id)).filter(Boolean); if (ps.length < 2) return null;
    const [keep, ...rest] = ps;
    keep.exemplars = farthestFirst([...ps.flatMap((p) => p.exemplars.map((e) => e.f))], MAX_EX).map(toEx);
    if (!keep.name) keep.name = (rest.find((p) => p.name) || {}).name || null;
    keep.last = ps.reduce((a, p) => a + (p.last || 0), 0);
    DB.people = DB.people.filter((p) => !rest.includes(p)); savePeople(); return keep;
  },
  learn: learnPerson,
};

window.Analyzer = { scene, people, People, SCENE_LABELS };
})();
