"use strict";
// Builds one ffmpeg command for the whole video: Ken Burns motion per photo, cross transitions on the beat,
// a pulse and flash on every beat, a colour look, title and captions, and the music mixed in with fades.
const fs = require("fs");
const fsp = fs.promises;
const path = require("path");
const os = require("os");
const { run } = require("./ff");

const STYLES = {
  punchy: { name: "Punchy", note: "Fast cuts, slides and zooms, a kick on every beat. Made for Shorts and Reels.", trans: ["slideleft", "zoomin", "wipeleft", "slideup", "circleopen", "slideright"], xf: 0.2, pulse: 0.04, flash: 0.07, look: "vivid", grain: 0, vignette: false, shift: false },
  dreamy: { name: "Dreamy", note: "Slow dissolves, warm colour, soft edges.", trans: ["fade", "dissolve", "fadegrays"], xf: 0.7, pulse: 0, flash: 0, look: "warm", grain: 5, vignette: true, shift: false },
  clean: { name: "Clean", note: "Simple fades and a gentle pulse. Good for slideshows.", trans: ["fade", "smoothleft", "smoothright"], xf: 0.45, pulse: 0.015, flash: 0, look: "none", grain: 0, vignette: false, shift: false },
  retro: { name: "Retro", note: "Film grain, colour fringing, pixel and slice transitions.", trans: ["pixelize", "hlslice", "vuslice", "squeezev"], xf: 0.28, pulse: 0.03, flash: 0.05, look: "film", grain: 16, vignette: true, shift: true },
};
const LOOKS = {
  none: "", vivid: "eq=saturation=1.3:contrast=1.07", warm: "eq=saturation=1.12:contrast=1.04,colorbalance=rs=.05:gs=.01:bs=-.05:rm=.03:bm=-.03",
  cool: "eq=saturation=1.1:contrast=1.05,colorbalance=rs=-.04:bs=.06:bm=.03", film: "eq=saturation=0.9:contrast=1.1:gamma=1.04,colorbalance=rs=.03:bs=-.03:rh=.03:bh=-.04",
  mono: "hue=s=0,eq=contrast=1.15",
};
const MOTION = ["in", "panR", "out", "panL"];

const n = (v) => (+v).toFixed(4);

/** Frame size for a format. Even numbers only (H.264 needs them). */
function frameSize(aspect, quality) {
  const long = quality === "preview" ? 640 : 1920, short = quality === "preview" ? 360 : 1080;
  return aspect === "16:9" ? { W: long, H: short } : aspect === "1:1" ? { W: short, H: short } : { W: short, H: long };
}

/**
 * clips: [{ file, label }]  (pictures already cut to the frame, 1.3x oversize)
 * Returns the plan: the ffmpeg arguments and the total length.
 */
async function buildArgs(o, tmp) {
  const { W, H } = frameSize(o.aspect, o.quality), fps = o.quality === "preview" ? 24 : 30, st = STYLES[o.style] || STYLES.clean;
  const beat = o.beat && o.beatSync !== false ? o.beat : null;
  const beatLen = beat ? beat.beat : 0.5;
  const perClip = Math.max(0.8, o.secPerClip || 2);
  const beatsPer = beat ? Math.max(1, Math.round(perClip / beatLen)) : 0;
  const B = beat ? beatsPer * beatLen : perClip;               // time each photo owns
  const x = Math.min(st.xf, B * 0.45);                         // length of the overlap between photos
  const N = o.clips.length, tail = Math.min(0.5, x);
  const total = B * N + tail;
  const lines = [], inputs = [];
  const off = beat ? 0 : 0;

  o.clips.forEach((c, i) => {
    const d = B + x + (i === N - 1 ? 0 : 0);
    inputs.push("-framerate", String(fps), "-loop", "1", "-t", n(d), "-i", c.file);
    const F = Math.max(2, Math.round(d * fps)), P = `(on/${F})`, E = `(${P}*${P}*(3-2*${P}))`;
    const m = o.kenburns === false ? "still" : MOTION[i % MOTION.length];
    const z = m === "in" ? `1+0.22*${E}` : m === "out" ? `1.22-0.22*${E}` : m === "still" ? "1" : "1.14";
    const px = m === "panR" ? `(iw-iw/zoom)*${E}` : m === "panL" ? `(iw-iw/zoom)*(1-${E})` : "iw/2-(iw/zoom/2)";
    lines.push(`[${i}:v]zoompan=z='${z}':x='${px}':y='ih/2-(ih/zoom/2)':d=1:s=${W}x${H}:fps=${fps},setsar=1,format=yuv420p,settb=AVTB,setpts=PTS-STARTPTS,fps=${fps}[v${i}]`);
  });

  let last = "v0";
  for (let i = 1; i < N; i++) {
    const t = st.trans[(i - 1) % st.trans.length];
    lines.push(`[${last}][v${i}]xfade=transition=${t}:duration=${n(x)}:offset=${n(B * i)}[x${i}]`);
    last = "x" + i;
  }

  const post = ["null"];
  const O = n(0), Bs = n(beatLen);
  const ph = `mod(t-${O}+${Bs}*1000,${Bs})`;
  if (beat && o.pulse !== false && st.pulse > 0) {
    const k = n(st.pulse);
    post.push(`scale=w='trunc(iw*(1+${k}*exp(-9*${ph}))/2)*2':h='trunc(ih*(1+${k}*exp(-9*${ph}))/2)*2':eval=frame`, `crop=${W}:${H}`);
  }
  if (beat && o.flash !== false && st.flash > 0) post.push(`eq=brightness='${n(st.flash)}*exp(-14*${ph})':eval=frame`);
  const look = LOOKS[o.look || st.look] ?? ""; if (look) post.push(look);
  if (st.shift && o.quality !== "preview") post.push("rgbashift=rh=-2:bh=2");
  if ((o.grain ?? st.grain) > 0) post.push(`noise=alls=${o.grain ?? st.grain}:allf=t`);
  if (o.vignette ?? st.vignette) post.push("vignette=PI/5");
  const warnings = [];
  // Titles and captions arrive as transparent pictures drawn by the app window (so any installed font works, on any system) and are laid over the video.
  let seg = 0, cur = `[${last}]${post.join(",")}`, nin = N;
  const overlay = (png, a, b, fadeIn) => {
    const i = nin++; inputs.push("-framerate", String(fps), "-loop", "1", "-t", n(total), "-i", png);
    lines.push(`${cur}[p${seg}]`);
    lines.push(`[${i}:v]format=rgba,fade=t=in:st=${n(a)}:d=${fadeIn}:alpha=1,fade=t=out:st=${n(Math.max(a, b - 0.3))}:d=0.3:alpha=1[o${i}]`);
    cur = `[p${seg}][o${i}]overlay=0:0:enable='between(t,${n(a)},${n(b)})':format=auto`; seg++;
  };
  if (o.titlePng) overlay(o.titlePng, 0.2, 2.9, 0.4);
  if (o.captions) o.clips.forEach((c, i) => { if (c.capPng) overlay(c.capPng, B * i + 0.15, Math.min(total - 0.5, B * (i + 1) + x * 0.5), 0.25); });
  lines.push(`${cur},fade=t=in:st=0:d=0.35,fade=t=out:st=${n(Math.max(0, total - 0.6))}:d=0.6,format=yuv420p[vout]`);

  const args = ["-y", "-nostdin", "-v", "error", "-nostats", "-progress", "pipe:1", ...inputs];
  let hasAudio = false;
  if (o.music && o.music.file) {
    args.push("-ss", n(o.music.offset || 0), "-i", o.music.file);
    lines.push(`[${nin}:a]atrim=0:${n(total)},asetpts=PTS-STARTPTS,volume=${o.music.volume ?? 0.9},afade=t=in:st=0:d=0.5,afade=t=out:st=${n(Math.max(0, total - 1.2))}:d=1.2,aformat=sample_rates=44100:channel_layouts=stereo[aout]`);
    hasAudio = true;
  }
  const script = path.join(tmp, "graph.txt");
  await fsp.writeFile(script, lines.join(";\n"));
  args.push("-filter_complex_script", script, "-map", "[vout]");
  if (hasAudio) args.push("-map", "[aout]", "-c:a", "aac", "-b:a", "192k");
  args.push("-c:v", "libx264", "-preset", o.quality === "preview" ? "ultrafast" : "medium", "-crf", o.quality === "preview" ? "30" : "20", "-r", String(fps), "-t", n(total), "-movflags", "+faststart", o.out);
  return { args, total, W, H, fps, warnings };
}

async function render(o, { onProgress = () => {}, signal } = {}) {
  const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), "psvid-"));
  try {
    const plan = await buildArgs(o, tmp);
    await fsp.mkdir(path.dirname(o.out), { recursive: true });
    await run(plan.args, { signal, onLine: (l) => { const m = /^out_time_(?:us|ms)=(\d+)/.exec(l); if (m) onProgress(Math.min(1, +m[1] / 1e6 / plan.total)); } });
    return { out: o.out, seconds: plan.total, warnings: plan.warnings };
  } finally { fsp.rm(tmp, { recursive: true, force: true }).catch(() => {}); }
}
module.exports = { STYLES, LOOKS, render, frameSize };
