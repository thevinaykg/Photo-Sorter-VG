"use strict";
// Runs as a separate Node process (started with the Electron binary in "run as Node" mode), one copy of the face models per process.
// Keeping the native image and model libraries out of the Electron process also keeps a crash here from taking the app down.
const { FaceEngine } = require("./face-engine");
const sharp = require("sharp");
let engine;

function quantise(v) {
  let m = 0; for (const x of v) m = Math.max(m, Math.abs(x));
  const s = m / 127 || 1, q = new Int8Array(v.length); for (let i = 0; i < v.length; i++) q[i] = Math.round(v[i] / s);
  return { s, q: Buffer.from(q.buffer).toString("base64") };
}

async function thumb(file, b) { // a small square picture of one face, for the People screen
  const base = await sharp(file, { failOn: "none" }).rotate().resize({ width: 1280, height: 1280, fit: "inside", withoutEnlargement: true }).toBuffer({ resolveWithObject: true });
  const W = base.info.width, H = base.info.height, side = Math.min(Math.max(b[2] * W, b[3] * H) * 1.6, Math.min(W, H));
  const left = Math.round(Math.max(0, Math.min(W - side, (b[0] + b[2] / 2) * W - side / 2))), top = Math.round(Math.max(0, Math.min(H - side, (b[1] + b[3] / 2) * H - side / 2)));
  const buf = await sharp(base.data).extract({ left, top, width: Math.floor(side), height: Math.floor(side) }).resize(88, 88).jpeg({ quality: 82 }).toBuffer();
  return "data:image/jpeg;base64," + buf.toString("base64");
}

process.on("message", async (m) => {
  try {
    if (m.type === "init") { engine = await FaceEngine.create(m.dir, { threads: 1 }); process.send({ type: "ready" }); }
    else if (m.type === "analyse") {
      const r = await engine.analyse(m.path);
      process.send({ type: "result", id: m.id, W: r.width, H: r.height,
        f: r.faces.map((f) => ({ b: f.b, sc: +f.score.toFixed(3), px: Math.round(f.px), sh: +f.sharp.toFixed(1), yaw: +f.yaw.toFixed(3), ...quantise(f.emb) })) });
    } else if (m.type === "thumb") process.send({ type: "result", id: m.id, data: await thumb(m.path, m.b) });
  } catch (e) { process.send({ type: "error", id: m.id, message: String((e && e.message) || e) }); }
});
process.on("disconnect", () => process.exit(0));
