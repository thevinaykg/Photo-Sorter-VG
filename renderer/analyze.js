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

  /* ---------- people ---------- */
  let human;
  async function loadHuman(cb) {
    if (human) return human;
    if (!window.Human) throw userError("The face model files are missing from this install.");
    const base = {
      modelBasePath: "app://local/node_modules/@vladmandic/human/models/", debug: false, async: true, cacheSensitivity: 0, filter: { enabled: false },
      face: { enabled: true, detector: { rotation: false, maxDetected: 6, minConfidence: 0.5 }, mesh: { enabled: true }, iris: { enabled: false },
        description: { enabled: true }, emotion: { enabled: false }, antispoof: { enabled: false }, liveness: { enabled: false } },
      body: { enabled: false }, hand: { enabled: false }, object: { enabled: false }, gesture: { enabled: false }, segmentation: { enabled: false },
    };
    cb({ phase: "model", text: "Loading the face model…", pct: null });
    for (const backend of ["webgl", "cpu"]) {
      try { const h = new Human.Human({ ...base, backend }); await h.load(); await h.warmup(); human = h; return h; }
      catch (e) { console.warn("Human backend", backend, "failed", e); }
    }
    throw userError("The face model couldn’t start on this computer.");
  }
  async function people(items, cb) {
    const h = await loadHuman(cb);
    const clusters = []; // {desc, n, photos}
    let done = 0, next = 0;
    const SIM = 0.5;       // face-match threshold, higher = stricter
    const MIN_FACE = 0.06; // ignore faces narrower than 6% of the photo (strangers in the background)
    for (; next < items.length;) {
      const it = items[next++]; it.person = "No faces";
      try {
        const bmp = await createImageBitmap(it.mid);
        let r; try { r = await h.detect(bmp); } finally { bmp.close(); }
        const faces = (r.face || []).filter((f) => f.embedding && f.embedding.length && (f.score || 0) > 0.6 && f.box[2] / (r.width || bmp.width || 1) >= MIN_FACE);
        if (faces.length) {
          faces.sort((a, b) => b.box[2] * b.box[3] - a.box[2] * a.box[3]);
          const d = faces[0].embedding; let best = null, bs = 0;
          for (const c of clusters) { const s = h.match.similarity(d, c.desc); if (s > bs) { bs = s; best = c; } }
          if (best && bs >= SIM) { best.desc = best.desc.map((v, k) => (v * best.n + d[k]) / (best.n + 1)); best.n++; best.items.push(it); }
          else clusters.push({ desc: d.slice(), n: 1, items: [it] });
        }
      } catch (e) { console.warn("face analysis failed for", it.name, e); }
      cb({ phase: "run", done: ++done, total: items.length });
      if (done % 8 === 0) await new Promise((r) => setTimeout(r, 0)); // let the animation breathe
    }
    clusters.sort((a, b) => b.n - a.n);
    let k = 0;
    clusters.forEach((c) => {
      const name = c.n >= 3 ? `Person ${++k}` : "Other faces";
      c.items.forEach((it) => (it.person = name));
    });
  }

  window.Analyzer = { scene, people, SCENE_LABELS };
})();
