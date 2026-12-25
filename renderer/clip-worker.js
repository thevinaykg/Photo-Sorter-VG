// Scene classification with CLIP, entirely on this computer. Text prompts are embedded once, then each photo is only embedded and compared.
import { env, AutoTokenizer, AutoProcessor, CLIPTextModelWithProjection, CLIPVisionModelWithProjection, RawImage }
  from "app://local/node_modules/@huggingface/transformers/dist/transformers.min.js";

env.allowLocalModels = false;
env.useBrowserCache = true;
env.backends.onnx.wasm.wasmPaths = "app://local/node_modules/@huggingface/transformers/dist/";
env.backends.onnx.wasm.numThreads = 1;

const MODEL = "Xenova/clip-vit-base-patch32";
let processor, vision, textEmb, names;

function norm(v) { let s = 0; for (const x of v) s += x * x; s = Math.sqrt(s) || 1; return Float32Array.from(v, (x) => x / s); }

async function init(labels) {
  names = labels.map((l) => l[0]);
  const files = new Map();
  const progress_callback = (p) => {
    if (p.status === "progress" && p.file) {
      files.set(p.file, { loaded: p.loaded, total: p.total });
      let l = 0, t = 0; for (const f of files.values()) { l += f.loaded; t += f.total; }
      postMessage({ type: "progress", pct: t ? (l / t) * 100 : 0 });
    }
  };
  const opts = { dtype: "q8", progress_callback };
  const tokenizer = await AutoTokenizer.from_pretrained(MODEL, { progress_callback });
  const text = await CLIPTextModelWithProjection.from_pretrained(MODEL, opts);
  processor = await AutoProcessor.from_pretrained(MODEL, { progress_callback });
  vision = await CLIPVisionModelWithProjection.from_pretrained(MODEL, opts);
  const inputs = tokenizer(labels.map((l) => l[1]), { padding: true, truncation: true });
  const { text_embeds } = await text(inputs);
  const d = text_embeds.dims[1], data = text_embeds.data;
  textEmb = names.map((_, i) => norm(data.subarray(i * d, (i + 1) * d)));
  postMessage({ type: "progress", pct: 100 });
  postMessage({ type: "ready" });
}

async function classify(id, w, h, buf) {
  const img = new RawImage(new Uint8ClampedArray(buf), w, h, 4);
  const inputs = await processor(img);
  const { image_embeds } = await vision(inputs);
  const e = norm(image_embeds.data);
  const logits = textEmb.map((t) => { let s = 0; for (let i = 0; i < e.length; i++) s += e[i] * t[i]; return 100 * s; });
  const mx = Math.max(...logits), ex = logits.map((x) => Math.exp(x - mx)), sum = ex.reduce((a, b) => a + b, 0);
  let best = 0; ex.forEach((x, i) => { if (x > ex[best]) best = i; });
  postMessage({ type: "result", id, label: names[best], score: ex[best] / sum });
}

onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === "init") await init(m.labels);
    else if (m.type === "classify") await classify(m.id, m.w, m.h, m.data);
  } catch (err) {
    const msg = String(err && err.message || err);
    postMessage({ type: "error", id: m.type === "classify" ? m.id : null, message: msg, offline: /fetch|network|Failed to|load failed/i.test(msg) });
  }
};
