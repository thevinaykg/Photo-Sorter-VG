"use strict";
// Copies or moves files into the planned folders and keeps a log so the run can be undone.
const fs = require("fs");
const fsp = fs.promises;
const path = require("path");

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
function cleanSegment(s) {
  let v = String(s).replace(/[\\/:*?"<>|\u0000-\u001f]/g, "").replace(/[. ]+$/, "").replace(/^\.+/, "").trim();
  if (!v) v = "Untitled";
  if (RESERVED.test(v)) v = "_" + v;
  return v.slice(0, 80);
}
const cleanRel = rel => String(rel).split(/[\\/]/).filter(Boolean).map(cleanSegment).join(path.sep);

function stamp(ms) {
  const d = new Date(ms), p = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}`;
}

async function uniqueTarget(dir, base, ext, taken) {
  let n = 1, name = base + ext;
  for (;;) {
    const full = path.join(dir, name);
    if (!taken.has(full.toLowerCase())) {
      try { await fsp.access(full); } catch { taken.add(full.toLowerCase()); return full; }
    }
    n++; name = `${base} (${n})${ext}`;
  }
}

/**
 * @param {{plan:{path:string,dest:string,date:number}[], destRoot:string, mode:"copy"|"move", renameByDate:boolean,
 *   onProgress?:(done:number,total:number)=>void, isCancelled?:()=>boolean}} o
 */
async function runSort({ plan, destRoot, mode, renameByDate, onProgress = () => {}, isCancelled = () => false }) {
  await fsp.mkdir(destRoot, { recursive: true });
  const log = [], errors = [], taken = new Set();
  const made = new Set();
  let done = 0, i = 0;
  const worker = async () => {
    while (i < plan.length && !isCancelled()) {
      const it = plan[i++];
      try {
        const dir = path.join(destRoot, cleanRel(it.dest));
        if (!made.has(dir)) { await fsp.mkdir(dir, { recursive: true }); made.add(dir); }
        const ext = path.extname(it.path), base = renameByDate ? stamp(it.date) : path.basename(it.path, ext);
        const to = await uniqueTarget(dir, base, ext, taken);
        if (mode === "copy") {
          await fsp.copyFile(it.path, to, fs.constants.COPYFILE_EXCL);
        } else {
          try { await fsp.rename(it.path, to); }
          catch (e) {
            if (e.code !== "EXDEV") throw e;
            await fsp.copyFile(it.path, to, fs.constants.COPYFILE_EXCL);
            const [a, b] = await Promise.all([fsp.stat(it.path), fsp.stat(to)]);
            if (a.size !== b.size) throw new Error("size mismatch after copy");
            await fsp.unlink(it.path);
          }
        }
        log.push({ from: it.path, to });
      } catch (e) { errors.push({ path: it.path, error: String(e.message || e) }); }
      onProgress(++done, plan.length);
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  const logFile = path.join(destRoot, `.photo-sorter-log-${Date.now()}.json`);
  await fsp.writeFile(logFile, JSON.stringify({ mode, when: new Date().toISOString(), entries: log }, null, 1));
  return { logFile, done: log.length, errors, cancelled: isCancelled() };
}

async function undoSort(logFile) {
  const { mode, entries } = JSON.parse(await fsp.readFile(logFile, "utf8"));
  let restored = 0, missing = 0;
  const dirs = new Set();
  for (const e of entries.reverse()) {
    try {
      if (mode === "copy") { await fsp.unlink(e.to); restored++; }
      else {
        await fsp.mkdir(path.dirname(e.from), { recursive: true });
        try { await fsp.access(e.from); missing++; continue; } catch { /* source slot is free */ }
        try { await fsp.rename(e.to, e.from); } catch (x) { if (x.code !== "EXDEV") throw x; await fsp.copyFile(e.to, e.from); await fsp.unlink(e.to); }
        restored++;
      }
      dirs.add(path.dirname(e.to));
    } catch { missing++; }
  }
  // remove folders we created, deepest first, only when empty
  for (const d of [...dirs].sort((a, b) => b.length - a.length)) {
    let cur = d;
    for (;;) { try { await fsp.rmdir(cur); } catch { break; } cur = path.dirname(cur); }
  }
  await fsp.unlink(logFile).catch(() => {});
  return { restored, missing };
}

module.exports = { runSort, undoSort, cleanRel, cleanSegment };
