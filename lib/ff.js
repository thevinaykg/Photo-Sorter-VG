"use strict";
// Locates ffmpeg (bundled by the ffmpeg-static package, or one on PATH) and runs it.
const { spawn } = require("child_process");
let bin;
function ffmpegPath() {
  if (bin) return bin;
  try { const p = require("ffmpeg-static"); if (p && require("fs").existsSync(p)) return (bin = p); } catch { /* fall through */ }
  return (bin = "ffmpeg");
}
function run(args, { onLine, signal, collect } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpegPath(), args, { windowsHide: true });
    let err = "", out = [];
    if (signal) signal.onabort = () => p.kill();
    p.stdout.on("data", (d) => { if (collect) out.push(d); else if (onLine) String(d).split(/\r?\n/).forEach((l) => l && onLine(l)); });
    p.stderr.on("data", (d) => { err = (err + d).slice(-6000); });
    p.on("error", (e) => reject(new Error("ffmpeg could not start: " + e.message)));
    p.on("close", (code) => (code === 0 ? resolve(collect ? Buffer.concat(out) : err) : reject(new Error(signal && signal.aborted ? "cancelled" : "ffmpeg failed: " + err.split("\n").slice(-14).join("\n")))));
  });
}
module.exports = { ffmpegPath, run };
