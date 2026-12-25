"use strict";
// On-device analysis. Nothing here sends a photo anywhere:
//  - scenes: CLIP (zero-shot) running in a worker. The model file (~90 MB) is downloaded once and cached.
//  - people: SCRFD face detection + ArcFace recognition in worker threads (see lib/face-*.js).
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

  /* ---------- people: ArcFace recognition with a saved identity store ---------- */
  const api = window.sorter;
  const cos = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
  const norm = (v) => { let s = 0; for (const x of v) s += x * x; s = Math.sqrt(s) || 1; return Float32Array.from(v, (x) => x / s); };
  const fromB64 = (b, scale) => { const s = atob(b), f = new Float32Array(s.length); for (let i = 0; i < s.length; i++) f[i] = ((s.charCodeAt(i) << 24) >> 24) * scale; return norm(f); };
  const toB64 = (f) => { let m = 0; for (const x of f) m = Math.max(m, Math.abs(x)); const s = m / 127 || 1, u = new Uint8Array(f.length); for (let i = 0; i < f.length; i++) u[i] = Math.round(f[i] / s) & 255; let str = ""; for (let i = 0; i < u.length; i += 8192) str += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return { s, q: btoa(str) }; };

  // How sure the app must be before it files a photo under a person. "Strict" is the default: it prefers an honest
  // "Not sure who" folder over a wrong name.
  const STRICT = {
    strict:   { accept: 0.50, margin: 0.08, unsure: 0.36, cluster: 0.55 },
    balanced: { accept: 0.45, margin: 0.06, unsure: 0.32, cluster: 0.50 },
    loose:    { accept: 0.40, margin: 0.04, unsure: 0.28, cluster: 0.45 },
  };
  const MIN_PHOTOS = 3, MAX_EX = 10;
  const GOOD = { px: 56, score: 0.6, yaw: 0.45, sharp: 6 };  // a face below any of these is too small, unclear or turned away to trust
  const TINY = 40;                                          // faces under 40 px are background strangers: ignored
  const faceOk = (f) => f.px >= GOOD.px && f.sc >= GOOD.score && Math.abs(f.yaw) <= GOOD.yaw && f.sh >= GOOD.sharp;

  const DB = { nextNum: 1, people: [], strictness: "strict", loaded: false };
  let saveT;
  const prep = (p) => { p.ex = p.exemplars.map((e) => fromB64(e.q, e.s)); const c = new Float32Array(512); p.ex.forEach((v) => { for (let i = 0; i < 512; i++) c[i] += v[i]; }); p.cent = norm(c); };
  async function loadPeople() {
    if (DB.loaded) return DB;
    try { const t = await api.storeRead("people-v2.json"); if (t) { const j = JSON.parse(t); DB.nextNum = j.nextNum || 1; DB.people = j.people || []; DB.strictness = STRICT[j.strictness] ? j.strictness : "strict"; } } catch (e) { console.warn("people store unreadable", e); }
    DB.people.forEach(prep); DB.loaded = true; return DB;
  }
  const dump = () => JSON.stringify({ v: 2, nextNum: DB.nextNum, strictness: DB.strictness,
    people: DB.people.map(({ id, num, name, thumb, last, exemplars }) => ({ id, num, name, thumb, last, exemplars })) });
  let dirty = false;
  function savePeople() { dirty = true; clearTimeout(saveT); saveT = setTimeout(flushPeople, 300); }
  function flushPeople() { clearTimeout(saveT); if (!dirty) return Promise.resolve(); dirty = false; return api.storeWrite("people-v2.json", dump()); }
  addEventListener("pagehide", flushPeople);
  const label = (p) => p.name || `Person ${p.num}`;
  const newId = () => "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  function farthestFirst(vecs, k, start = 0) { // picks varied faces, so a few samples cover angles, ages and lighting
    if (vecs.length <= k) return vecs.slice();
    const out = [vecs[start]], d = vecs.map((v) => 1 - cos(v, vecs[start]));
    while (out.length < k) { let bi = 0; d.forEach((x, i) => { if (x > d[bi]) bi = i; }); out.push(vecs[bi]); vecs.forEach((v, i) => { d[i] = Math.min(d[i], 1 - cos(v, vecs[bi])); }); }
    return out;
  }
  // How strongly a face matches a person: mostly the closest sample face, partly the person's average face
  function score(p, e) { let top = -1; for (const v of p.ex) { const s = cos(e, v); if (s > top) top = s; } return 0.6 * top + 0.4 * cos(e, p.cent); }

  async function ensureFaceModels(cb) {
    cb({ phase: "model", text: "Checking the face model…", pct: null });
    const off = api.onModels((p) => cb({ phase: "model", text: p.text, pct: p.pct }));
    try { const r = await api.facesModels(); if (!r.ok) throw userError(`The face model couldn’t be downloaded: ${r.error}. Check your internet connection and try again. This is only needed once.`); }
    finally { off(); }
  }
  async function analyseFaces(photos, cb) {
    const off = api.onFaces((p) => cb({ phase: "run", done: p.done, total: p.total, cached: p.cached }));
    try { const r = await api.facesAnalyse(photos); if (!r.ok) throw userError("Face analysis stopped: " + r.error); return r.records; } finally { off(); }
  }
  const toFaces = (rec) => (rec.f || []).filter((f) => f.px >= TINY).map((f) => ({ ...f, e: fromB64(f.q, f.s), area: f.b[2] * f.b[3] })).sort((a, b) => b.area - a.area);

  async function people(items, cb) {
    await loadPeople(); await ensureFaceModels(cb);
    const recs = await analyseFaces(items.map((it) => ({ path: it.path, size: it.size, mtime: it.mtime })), cb);
    const T = STRICT[DB.strictness];
    DB.people.forEach((p) => { p.last = 0; p.added = 0; });
    const unknown = []; let known = 0, unsure = 0;
    items.forEach((it, i) => {
      it.person = "No faces"; it.personId = null; it.faceQ = null;
      const faces = toFaces(recs[i] || { f: [] }); if (!faces.length) return;
      const f = faces[0]; it.faceQ = f; // the biggest face is the photo's subject
      if (!faceOk(f)) { it.person = "Not sure who"; unsure++; return; }
      // score against everyone we know
      let best = null, bs = -1, second = -1;
      for (const p of DB.people) { const s = score(p, f.e); if (s > bs) { second = bs; bs = s; best = p; } else if (s > second) second = s; }
      if (best && bs >= T.accept && bs - Math.max(second, -1) >= T.margin) {
        it.person = label(best); it.personId = best.id; best.last++; known++;
        if (bs >= T.accept + 0.1 && best.ex.length < MAX_EX && best.added < 3 && best.ex.every((v) => cos(v, f.e) < 0.85)) { best.exemplars.push(toB64(f.e)); best.added++; }
      } else if (best && bs >= T.unsure) { it.person = "Not sure who"; unsure++; }
      else unknown.push({ it, f });
    });
    // faces nobody has named yet: group the ones that clearly belong together
    unknown.sort((a, b) => b.f.area - a.f.area);
    const cl = [];
    for (const u of unknown) {
      let bc = null, bs = 0; for (const c of cl) { const s = cos(u.f.e, c.c); if (s > bs) { bs = s; bc = c; } }
      if (bc && bs >= T.cluster) { for (let i = 0; i < 512; i++) bc.sum[i] += u.f.e[i]; bc.c = norm(bc.sum); bc.m.push(u); }
      else cl.push({ sum: Float32Array.from(u.f.e), c: u.f.e, m: [u] });
    }
    for (let i = 0; i < cl.length; i++) for (let j = cl.length - 1; j > i; j--) if (cos(cl[i].c, cl[j].c) >= T.cluster + 0.08) { cl[i].m.push(...cl[j].m); cl[i].sum = cl[i].sum.map((v, k) => v + cl[j].sum[k]); cl[i].c = norm(cl[i].sum); cl.splice(j, 1); }
    let created = 0;
    cl.sort((a, b) => b.m.length - a.m.length);
    for (const c of cl) {
      if (c.m.length < MIN_PHOTOS) { c.m.forEach((u) => { u.it.person = "Other faces"; }); continue; }
      const embs = c.m.map((u) => u.f.e), start = embs.reduce((bi, e, i) => (cos(e, c.c) > cos(embs[bi], c.c) ? i : bi), 0);
      const person = { id: newId(), num: DB.nextNum++, name: null, thumb: null, last: c.m.length, added: 0, exemplars: farthestFirst(embs, 8, start).map(toB64) };
      const rep = c.m.slice().sort((a, b) => b.f.area - a.f.area)[0];
      try { person.thumb = await api.faceThumb({ path: rep.it.path, b: rep.f.b }); } catch { /* no thumbnail */ }
      prep(person); DB.people.push(person); created++;
      c.m.forEach((u) => { u.it.person = label(person); u.it.personId = person.id; });
    }
    DB.people.forEach((p) => { if (p.added) prep(p); });
    savePeople(); await flushPeople();
    return { known, created, unsure };
  }

  /** Teach the app a person from a handful of photos. */
  async function learnPerson(name, paths, cb) {
    await loadPeople(); await ensureFaceModels(cb);
    // size and time are only used as a cache key; reference photos always get re-checked
    const recs = await analyseFaces(paths.map((p) => ({ path: p, size: 0, mtime: Date.now() })), cb);
    const faces = [];
    recs.forEach((r, i) => { const f = toFaces(r)[0]; if (f && faceOk(f)) faces.push({ ...f, path: paths[i] }); });
    if (!faces.length) throw userError("No clear, front-facing face was found in those photos. Use photos where the face is large, sharp and looking at the camera.");
    // keep only faces that agree with each other, so one stray photo of someone else can't poison the profile
    const sims = faces.map((f) => faces.map((g) => cos(f.e, g.e)));
    const med = sims.map((row, i) => ({ i, t: row.reduce((a, b) => a + b, 0) })).sort((a, b) => b.t - a.t)[0].i;
    const good = faces.filter((f, i) => i === med || sims[med][i] >= 0.35), dropped = paths.length - good.length;
    if (good.length < 2 && faces.length > 1) throw userError("Those photos don’t seem to show the same person. Pick photos of just one person.");
    const T = STRICT[DB.strictness];
    let match = null, bs = 0; const mean = norm(good.reduce((a, g) => a.map((v, k) => v + g.e[k]), new Float32Array(512)));
    for (const p of DB.people) { const s = score(p, mean); if (s > bs) { bs = s; match = p; } }
    const exs = farthestFirst(good.map((g) => g.e), 10, good.findIndex((g) => g === faces[med])).map(toB64);
    const rep = good.slice().sort((a, b) => b.area - a.area)[0];
    if (match && bs >= T.accept) {
      match.exemplars = farthestFirst([...match.ex, ...exs.map((e) => fromB64(e.q, e.s))], MAX_EX).map(toB64);
      if (name) match.name = name; prep(match); savePeople(); await flushPeople();
      return { person: match, merged: true, used: good.length, dropped, few: good.length < 3 };
    }
    const person = { id: newId(), num: DB.nextNum++, name: name || null, thumb: await api.faceThumb({ path: rep.path, b: rep.b }).catch(() => null), last: 0, added: 0, exemplars: exs };
    prep(person); DB.people.push(person); savePeople(); await flushPeople();
    return { person, merged: false, used: good.length, dropped, few: good.length < 3 };
  }

  const People = {
    load: loadPeople, label, flush: flushPeople,
    list: () => DB.people,
    rename(id, name) { const p = DB.people.find((x) => x.id === id); if (p) { p.name = (name || "").trim() || null; savePeople(); } },
    remove(id) { DB.people = DB.people.filter((p) => p.id !== id); savePeople(); },
    merge(ids) {
      const ps = ids.map((id) => DB.people.find((p) => p.id === id)).filter(Boolean); if (ps.length < 2) return null;
      const [keep, ...rest] = ps;
      keep.exemplars = farthestFirst(ps.flatMap((p) => p.ex), MAX_EX).map(toB64);
      if (!keep.name) keep.name = (rest.find((p) => p.name) || {}).name || null;
      keep.last = ps.reduce((a, p) => a + (p.last || 0), 0); prep(keep);
      DB.people = DB.people.filter((p) => !rest.includes(p)); savePeople(); return keep;
    },
    strictness: () => DB.strictness,
    setStrictness(v) { if (STRICT[v]) { DB.strictness = v; savePeople(); } },
    learn: learnPerson,
  };

  window.Analyzer = { scene, people, People, SCENE_LABELS };
})();
