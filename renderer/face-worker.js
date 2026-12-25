// One face-analysis worker. Several run side by side (see analyze.js).
// Stage 1 finds faces cheaply. Stage 2 runs the expensive face-identity model only on a tight crop of faces big enough to matter.
import { Human } from "app://local/node_modules/@vladmandic/human/dist/human.esm.js";

const MIN_FACE = 0.06;   // faces narrower than 6% of the photo are ignored (strangers in the background)
const MAX_FACES = 3;     // identity is computed for at most the 3 biggest faces per photo
let human;

const cfg = (full) => ({
  face: {
    enabled: true,
    detector: { rotation: false, maxDetected: full ? 1 : 12, minConfidence: 0.5 },
    mesh: { enabled: full }, iris: { enabled: false }, description: { enabled: full },
    emotion: { enabled: false }, antispoof: { enabled: false }, liveness: { enabled: false },
  },
});

async function init() {
  human = new Human({
    modelBasePath: "app://local/node_modules/@vladmandic/human/models/",
    backend: "wasm", wasmPath: "app://local/node_modules/@tensorflow/tfjs-backend-wasm/dist/",
    debug: false, async: true, cacheSensitivity: 0, filter: { enabled: false },
    body: { enabled: false }, hand: { enabled: false }, object: { enabled: false }, gesture: { enabled: false }, segmentation: { enabled: false },
    ...cfg(true),
  });
  await human.load();
  await human.warmup();
}

function quantise(vec) {
  let m = 0; for (let i = 0; i < vec.length; i++) { const a = Math.abs(vec[i]); if (a > m) m = a; }
  const s = m / 127 || 1, q = new Int8Array(vec.length);
  for (let i = 0; i < vec.length; i++) q[i] = Math.round(vec[i] / s);
  return { s, q };
}

const TARGET = 960; // faces are looked for in a 960 px copy, decoded straight from the original

async function decode(url, w, h) {
  const resp = await fetch(url); if (!resp.ok) throw new Error("read failed");
  const blob = await resp.blob(), big = Math.max(w || 0, h || 0);
  let bmp = await createImageBitmap(blob, big > TARGET * 1.5 ? (w >= h ? { resizeWidth: TARGET, resizeQuality: "medium" } : { resizeHeight: TARGET, resizeQuality: "medium" }) : undefined);
  const m = Math.max(bmp.width, bmp.height);
  if (m > TARGET * 1.2) { // dimensions were unknown: scale down now
    const k = TARGET / m, c = new OffscreenCanvas(Math.round(bmp.width * k), Math.round(bmp.height * k)); c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close(); bmp = await createImageBitmap(c);
  }
  return bmp;
}

async function analyse(url, w, h) {
  const bmp = await decode(url, w, h);
  const W = bmp.width, H = bmp.height;
  try {
    const r1 = await human.detect(bmp, cfg(false));
    const found = (r1.face || []).filter((f) => (f.score || f.boxScore || 0) > 0.6 && f.box[2] / W >= MIN_FACE)
      .sort((a, b) => b.box[2] * b.box[3] - a.box[2] * a.box[3]).slice(0, MAX_FACES);
    const faces = [], transfer = [];
    for (const f of found) {
      const [x, y, w, h] = f.box, side = Math.min(Math.max(w, h) * 1.8, Math.max(W, H));
      const sx = Math.max(0, Math.min(W - Math.min(side, W), x + w / 2 - side / 2)), sy = Math.max(0, Math.min(H - Math.min(side, H), y + h / 2 - side / 2));
      const sw = Math.min(side, W - sx), sh = Math.min(side, H - sy), OUT = 256;
      const c = new OffscreenCanvas(OUT, OUT); c.getContext("2d").drawImage(bmp, sx, sy, sw, sh, 0, 0, OUT, OUT);
      const r2 = await human.detect(c, cfg(true));
      const best = (r2.face || []).filter((g) => g.embedding && g.embedding.length).sort((a, b) => (b.score || 0) - (a.score || 0))[0];
      if (!best) continue;
      const { s, q } = quantise(best.embedding);
      faces.push({ b: [x / W, y / H, w / W, h / H], s, q }); transfer.push(q.buffer);
    }
    return { out: { W, H, faces }, transfer };
  } finally { bmp.close(); }
}

onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === "init") { await init(); postMessage({ type: "ready" }); }
    else if (m.type === "analyse") { const { out, transfer } = await analyse(m.url, m.w, m.h); postMessage({ type: "result", id: m.id, ...out }, transfer); }
  } catch (err) { postMessage({ type: "error", id: m.id, message: String(err && err.message || err) }); }
};
