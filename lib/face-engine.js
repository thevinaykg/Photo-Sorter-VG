"use strict";
// Face detection (SCRFD) and face recognition (ArcFace, 512-d) with onnxruntime. Everything runs locally.
// Models: InsightFace "buffalo_m" pack: det_2.5g.onnx and w600k_r50.onnx (non-commercial research licence).
const path = require("path");
const ort = require("onnxruntime-node");
const sharp = require("sharp");

const SRC = 1280;        // faces are cut out of a copy no bigger than this
const DET = 640;         // detector input size
const TEMPLATE = [[38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366], [41.5493, 92.3655], [70.7299, 92.2041]]; // ArcFace 112x112 landmarks

class FaceEngine {
  static async create(dir, { threads = 1 } = {}) {
    const opts = { executionProviders: ["cpu"], intraOpNumThreads: threads, graphOptimizationLevel: "all", logSeverityLevel: 3 };
    const [det, rec] = await Promise.all([
      ort.InferenceSession.create(path.join(dir, "det_2.5g.onnx"), opts),
      ort.InferenceSession.create(path.join(dir, "w600k_r50.onnx"), opts),
    ]);
    return new FaceEngine(det, rec);
  }
  constructor(det, rec) { this.det = det; this.rec = rec; }

  /** @returns {Promise<{width:number,height:number,faces:object[]}>} faces are sorted by size, biggest first */
  async analyse(input) {
    const { data, info } = await sharp(input, { failOn: "none" }).rotate().resize({ width: SRC, height: SRC, fit: "inside", withoutEnlargement: true })
      .removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const W = info.width, H = info.height;
    const boxes = await this.detect(data, W, H);
    const faces = [];
    for (const f of boxes.slice(0, 4)) {
      const crop = alignCrop(data, W, H, f.kps);
      const emb = await this.embed(crop);
      faces.push({
        b: [f.box[0] / W, f.box[1] / H, (f.box[2] - f.box[0]) / W, (f.box[3] - f.box[1]) / H], score: f.score,
        px: Math.min(f.box[2] - f.box[0], f.box[3] - f.box[1]),           // face size in pixels of the analysed copy
        sharp: laplacianVar(crop), yaw: yawRatio(f.kps), emb,
      });
    }
    return { width: W, height: H, faces };
  }

  async detect(rgb, W, H) {
    const scale = Math.min(DET / W, DET / H);
    const lb = await sharp(rgb, { raw: { width: W, height: H, channels: 3 } })
      .resize(DET, DET, { fit: "contain", position: "left top", background: { r: 0, g: 0, b: 0 } }).raw().toBuffer();
    const n = DET * DET, input = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) input[c * n + i] = (lb[i * 3 + c] - 127.5) / 128;
    const out = await this.det.run({ [this.det.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, DET, DET]) });
    const names = this.det.outputNames, strides = [8, 16, 32], dets = [];
    strides.forEach((stride, k) => {
      const scores = out[names[k]].data, bbox = out[names[k + 3]].data, kps = out[names[k + 6]].data, g = DET / stride;
      for (let idx = 0; idx < scores.length; idx++) {
        const s = scores[idx]; if (s < 0.5) continue;
        const cell = idx >> 1, cx = (cell % g) * stride, cy = ((cell / g) | 0) * stride; // two anchors per cell
        const box = [cx - bbox[idx * 4] * stride, cy - bbox[idx * 4 + 1] * stride, cx + bbox[idx * 4 + 2] * stride, cy + bbox[idx * 4 + 3] * stride].map((v) => v / scale);
        const pts = []; for (let p = 0; p < 5; p++) pts.push([(cx + kps[idx * 10 + p * 2] * stride) / scale, (cy + kps[idx * 10 + p * 2 + 1] * stride) / scale]);
        dets.push({ box, kps: pts, score: s });
      }
    });
    dets.sort((a, b) => b.score - a.score);
    const keep = [];
    for (const d of dets) if (keep.every((k) => iou(k.box, d.box) < 0.4)) keep.push(d);
    keep.forEach((d) => { d.box[0] = Math.max(0, d.box[0]); d.box[1] = Math.max(0, d.box[1]); d.box[2] = Math.min(W, d.box[2]); d.box[3] = Math.min(H, d.box[3]); });
    return keep.sort((a, b) => (b.box[2] - b.box[0]) * (b.box[3] - b.box[1]) - (a.box[2] - a.box[0]) * (a.box[3] - a.box[1]));
  }

  async embed(crop) { // crop: 112x112 RGB bytes
    const n = 112 * 112, input = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) input[c * n + i] = (crop[i * 3 + c] - 127.5) / 127.5;
    const out = await this.rec.run({ [this.rec.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, 112, 112]) });
    const v = out[this.rec.outputNames[0]].data; let s = 0; for (const x of v) s += x * x; s = Math.sqrt(s) || 1;
    return Float32Array.from(v, (x) => x / s);
  }
}

function iou(a, b) {
  const x1 = Math.max(a[0], b[0]), y1 = Math.max(a[1], b[1]), x2 = Math.min(a[2], b[2]), y2 = Math.min(a[3], b[3]);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1), ua = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter;
  return ua > 0 ? inter / ua : 0;
}

// Similarity transform (scale, rotation, shift) that maps the detected landmarks onto the ArcFace template
function similarity(src) {
  const n = 5; let sx = 0, sy = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) { sx += src[i][0]; sy += src[i][1]; dx += TEMPLATE[i][0]; dy += TEMPLATE[i][1]; }
  sx /= n; sy /= n; dx /= n; dy /= n;
  let a = 0, b = 0, d = 0;
  for (let i = 0; i < n; i++) {
    const px = src[i][0] - sx, py = src[i][1] - sy, qx = TEMPLATE[i][0] - dx, qy = TEMPLATE[i][1] - dy;
    a += px * qx + py * qy; b += px * qy - py * qx; d += px * px + py * py;
  }
  const ca = a / d, cb = b / d; // [ca -cb; cb ca]
  return { ca, cb, tx: dx - (ca * sx - cb * sy), ty: dy - (cb * sx + ca * sy) };
}
function alignCrop(rgb, W, H, kps) {
  const { ca, cb, tx, ty } = similarity(kps), det = ca * ca + cb * cb, out = new Uint8Array(112 * 112 * 3);
  for (let y = 0; y < 112; y++) for (let x = 0; x < 112; x++) { // inverse map destination pixel -> source, bilinear sample
    const px = x - tx, py = y - ty, sx = (ca * px + cb * py) / det, sy = (-cb * px + ca * py) / det;
    const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0, o = (y * 112 + x) * 3;
    for (let c = 0; c < 3; c++) {
      const g = (xx, yy) => { xx = xx < 0 ? 0 : xx >= W ? W - 1 : xx; yy = yy < 0 ? 0 : yy >= H ? H - 1 : yy; return rgb[(yy * W + xx) * 3 + c]; };
      out[o + c] = (g(x0, y0) * (1 - fx) + g(x0 + 1, y0) * fx) * (1 - fy) + (g(x0, y0 + 1) * (1 - fx) + g(x0 + 1, y0 + 1) * fx) * fy;
    }
  }
  return out;
}
function laplacianVar(rgb112) { // sharpness of the aligned face: variance of the Laplacian of its luma
  const n = 112, g = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) g[i] = 0.299 * rgb112[i * 3] + 0.587 * rgb112[i * 3 + 1] + 0.114 * rgb112[i * 3 + 2];
  let s = 0, s2 = 0, c = 0;
  for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) { const l = g[(y - 1) * n + x] + g[(y + 1) * n + x] + g[y * n + x - 1] + g[y * n + x + 1] - 4 * g[y * n + x]; s += l; s2 += l * l; c++; }
  const m = s / c; return s2 / c - m * m;
}
function yawRatio(k) { const eyeMidX = (k[0][0] + k[1][0]) / 2, d = k[1][0] - k[0][0]; return d > 1 ? (k[2][0] - eyeMidX) / d : 1; }

const cos = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
module.exports = { FaceEngine, cos, SRC };
