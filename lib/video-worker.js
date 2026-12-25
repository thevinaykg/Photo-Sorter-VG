"use strict";
// Image work for the Video Maker, in its own Node process (same reason as the face worker: keep native sharp out of Electron's process).
const sharp = require("sharp");

async function metrics(file) {
  const { data, info } = await sharp(file, { failOn: "none" }).rotate().resize(256, 256, { fit: "inside" }).greyscale().raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height;
  let sum = 0, s2 = 0, n = 0, luma = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, v = 4 * data[i] - data[i - 1] - data[i + 1] - data[i - w] - data[i + w];
    sum += v; s2 += v * v; n++; luma += data[i];
  }
  const sharpV = s2 / n - (sum / n) ** 2;
  const g = await sharp(file, { failOn: "none" }).rotate().resize(9, 8, { fit: "fill" }).greyscale().raw().toBuffer();
  let hi = 0, lo = 0;
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) { const bit = g[r * 9 + c] > g[r * 9 + c + 1] ? 1 : 0, k = r * 8 + c; if (k < 32) hi = (hi * 2 + bit) >>> 0; else lo = (lo * 2 + bit) >>> 0; }
  const m = await sharp(file, { failOn: "none" }).metadata();
  const swap = (m.orientation || 1) >= 5;
  return { W: swap ? m.height : m.width, H: swap ? m.width : m.height, sharp: +sharpV.toFixed(1), luma: +(luma / n).toFixed(1), dh: [hi, lo] };
}

// Fills a frame of outW x outH from a photo. "crop" keeps the area around `focus` (a face centre) or the most eye-catching area;
// "blur" shows the whole photo over a blurred, darkened copy of itself, the usual look for landscape photos in a vertical video.
async function prep({ path: file, outW, outH, focus, mode, out }) {
  const base = await sharp(file, { failOn: "none" }).rotate().resize({ width: 4000, height: 4000, fit: "inside", withoutEnlargement: true }).toBuffer({ resolveWithObject: true });
  const W = base.info.width, H = base.info.height;
  let pipe;
  if (mode === "blur" && Math.abs(W / H - outW / outH) > 0.2) {
    const bg = await sharp(base.data).resize(outW, outH, { fit: "cover" }).blur(28).modulate({ brightness: 0.55, saturation: 1.2 }).toBuffer();
    const fg = await sharp(base.data).resize(outW, outH, { fit: "inside" }).toBuffer();
    pipe = sharp(bg).composite([{ input: fg, gravity: "centre" }]);
  } else if (focus) {
    const sc = Math.max(outW / W, outH / H), cw = Math.min(W, Math.round(outW / sc)), ch = Math.min(H, Math.round(outH / sc));
    const left = Math.round(Math.max(0, Math.min(W - cw, focus[0] * W - cw / 2))), top = Math.round(Math.max(0, Math.min(H - ch, focus[1] * H - ch * 0.42))); // faces sit a little above centre
    pipe = sharp(base.data).extract({ left, top, width: cw, height: ch }).resize(outW, outH, { fit: "fill" });
  } else pipe = sharp(base.data).resize(outW, outH, { fit: "cover", position: sharp.strategy.attention });
  await pipe.jpeg({ quality: 90, mozjpeg: false }).toFile(out);
  return { out };
}

process.on("message", async (m) => {
  try { process.send({ id: m.id, ok: true, r: m.type === "metrics" ? await metrics(m.path) : await prep(m) }); }
  catch (e) { process.send({ id: m.id, ok: false, error: String((e && e.message) || e) }); }
});
process.on("disconnect", () => process.exit(0));
