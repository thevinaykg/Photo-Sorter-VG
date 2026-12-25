"use strict";
const { app, BrowserWindow, ipcMain, dialog, shell, protocol, net } = require("electron");
const path = require("path");
const fs = require("fs");
const { pathToFileURL } = require("url");
const { scanFolder, describeFiles } = require("./lib/scan");
const { runSort, undoSort } = require("./lib/sort");
const { listDrives } = require("./lib/drives");
const { ensureModels, modelsReady } = require("./lib/models");
const os = require("os");
const music = require("./lib/music");
const { analyseBeats } = require("./lib/beats");
const { Workers, selectBest, focusOf } = require("./lib/video-ai");
const video = require("./lib/video");
const { FacePool, faceThumb } = require("./lib/face-pool");

// One origin for the UI, the workers and the photo files, so workers can fetch what they need.
protocol.registerSchemesAsPrivileged([{ scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } }]);

let win, cancelScan = false, cancelSort = false;
const allowedRoots = new Set();
const videoFiles = new Set(); // videos this app wrote, the only ones the player may open // photos can only be read from folders the user picked

function createWindow() {
  win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 980, minHeight: 640, backgroundColor: "#08090c", title: "Photo Sorter", show: false,
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.setMenuBarVisibility(false);
  win.once("ready-to-show", () => win.show());
  win.loadURL("app://local/renderer/index.html");
}

app.whenReady().then(() => {
  protocol.handle("app", async (req) => {
    const u = new URL(req.url);
    if (u.pathname === "/photo") {
      const p = path.resolve(u.searchParams.get("p") || "");
      const ok = [...allowedRoots].some(r => { const rel = path.relative(r, p); return rel && !rel.startsWith("..") && !path.isAbsolute(rel); });
      if (!ok) return new Response("forbidden", { status: 403 });
      return net.fetch(pathToFileURL(p).toString());
    }
    const rel = decodeURIComponent(u.pathname);
    if (u.pathname === "/video") { // finished videos and previews made by this app, with range support so the player can seek
      const p = path.resolve(u.searchParams.get("p") || "");
      if (!videoFiles.has(p)) return new Response("forbidden", { status: 403 });
      return net.fetch(pathToFileURL(p).toString(), { headers: req.headers });
    }
    const allowed = rel.startsWith("/renderer/") || rel.startsWith("/node_modules/@huggingface/transformers/dist/");
    const full = path.join(__dirname, rel);
    if (!allowed || !full.startsWith(__dirname)) return new Response("not found", { status: 404 });
    return net.fetch(pathToFileURL(full).toString());
  });
  createWindow();
  app.on("activate", () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});
app.on("window-all-closed", () => app.quit());

const send = (ch, payload) => { if (win && !win.isDestroyed()) win.webContents.send(ch, payload); };

ipcMain.handle("env", () => ({ platform: process.platform, pictures: app.getPath("pictures"), home: app.getPath("home") }));
ipcMain.handle("drives", () => listDrives());
ipcMain.handle("pickFolder", async (_e, { title, defaultPath }) => {
  const r = await dialog.showOpenDialog(win, { title, defaultPath, properties: ["openDirectory", "createDirectory"] });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle("scan", async (_e, { root, exclude }) => {
  cancelScan = false; allowedRoots.add(path.resolve(root));
  try {
    const r = await scanFolder({ root, exclude, isCancelled: () => cancelScan, onProgress: p => send("scan:progress", p) });
    return { ok: true, ...r };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
});
ipcMain.handle("scan:cancel", () => { cancelScan = true; });
ipcMain.handle("freeSpace", async (_e, dir) => {
  try { let d = dir; while (!fs.existsSync(d) && path.dirname(d) !== d) d = path.dirname(d); const s = await fs.promises.statfs(d); return s.bavail * s.bsize; } catch { return null; }
});
ipcMain.handle("sort", async (_e, { plan, destRoot, mode, renameByDate }) => {
  cancelSort = false;
  try {
    const r = await runSort({ plan, destRoot, mode, renameByDate, isCancelled: () => cancelSort, onProgress: (done, total) => send("sort:progress", { done, total }) });
    return { ok: true, ...r };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
});
ipcMain.handle("sort:cancel", () => { cancelSort = true; });
ipcMain.handle("undo", async (_e, logFile) => { try { return { ok: true, ...(await undoSort(logFile)) }; } catch (e) { return { ok: false, error: String(e.message || e) }; } });
const isAllowed = (p) => { const r = path.resolve(p); return [...allowedRoots].some((root) => { const rel = path.relative(root, r); return rel && !rel.startsWith("..") && !path.isAbsolute(rel); }); };
const dataDir = () => app.getPath("userData");
const modelDir = () => path.join(dataDir(), "models");
ipcMain.handle("faces:models", async () => {
  try { await ensureModels(modelDir(), (p) => send("models:progress", p)); return { ok: true }; }
  catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
});
ipcMain.handle("faces:analyse", async (_e, photos) => {
  try {
    const ok = photos.map((p) => isAllowed(p.path));
    const pool = new FacePool({ modelDir: modelDir(), dataDir: dataDir() });
    const done = await pool.analyse(photos.filter((_, i) => ok[i]), (p) => send("faces:progress", p));
    let k = 0; // keep the answer aligned with the request; anything outside the folders you picked is skipped
    return { ok: true, records: photos.map((p, i) => (ok[i] ? done[k++] : { k: "", W: 0, H: 0, f: [], err: "not allowed" })) };
  } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
});
ipcMain.handle("faces:thumb", async (_e, { path: file, b }) => (isAllowed(file) ? faceThumb(file, b) : null));

// small persistent stores (people, face cache) live in the app's own data folder
const storeFile = (name) => path.join(app.getPath("userData"), String(name).replace(/[^a-z0-9._-]/gi, "_"));
ipcMain.handle("store:read", async (_e, name) => { try { return await fs.promises.readFile(storeFile(name), "utf8"); } catch { return null; } });
ipcMain.handle("store:write", async (_e, name, text) => {
  const f = storeFile(name), tmp = f + ".tmp"; await fs.promises.mkdir(path.dirname(f), { recursive: true });
  await fs.promises.writeFile(tmp, text); await fs.promises.rename(tmp, f); return true;
});
ipcMain.handle("store:append", async (_e, name, text) => { const f = storeFile(name); await fs.promises.mkdir(path.dirname(f), { recursive: true }); await fs.promises.appendFile(f, text); return true; });
ipcMain.handle("pickPhotos", async (_e, { title }) => {
  const r = await dialog.showOpenDialog(win, { title, defaultPath: app.getPath("pictures"), properties: ["openFile", "multiSelections"],
    filters: [{ name: "Photos", extensions: ["jpg", "jpeg", "png", "webp", "bmp", "gif", "tif", "tiff", "avif"] }] });
  if (r.canceled) return [];
  r.filePaths.forEach((p) => allowedRoots.add(path.dirname(path.resolve(p))));
  return r.filePaths;
});
ipcMain.handle("open", (_e, p) => shell.openPath(p));
ipcMain.handle("reveal", (_e, p) => { shell.showItemInFolder(String(p)); });

// ---------- Video Maker ----------
let vidAbort = null;
const musicDir = () => path.join(dataDir(), "music");
const dataUrlToFile = async (url, file) => { const m = /^data:image\/png;base64,(.+)$/.exec(url || ""); if (!m) return null; await fs.promises.writeFile(file, Buffer.from(m[1], "base64")); return file; };

ipcMain.handle("video:addFolders", async () => {
  const r = await dialog.showOpenDialog(win, { title: "Choose folders of photos", defaultPath: app.getPath("pictures"), properties: ["openDirectory", "multiSelections"] });
  if (r.canceled) return [];
  const out = [];
  for (const root of r.filePaths) {
    allowedRoots.add(path.resolve(root));
    try { out.push(...(await scanFolder({ root, quick: true, onProgress: (p) => send("video:progress", { phase: "list", ...p }) })).items); } catch { /* skip unreadable folder */ }
  }
  return out;
});
ipcMain.handle("video:addPhotos", async (_e, paths) => describeFiles(paths.filter(isAllowed)));

ipcMain.handle("video:plan", async (_e, { items, count, faces }) => {
  const photos = items.filter((p) => isAllowed(p.path));
  const w = new Workers(); w.open();
  try {
    const mets = await w.map(photos, (p) => ({ type: "metrics", path: p.path }), (d) => send("video:progress", { phase: "look", done: d, total: photos.length }));
    let recs = null;
    if (faces && (await modelsReady(modelDir()))) {
      try { recs = await new FacePool({ modelDir: modelDir(), dataDir: dataDir() }).analyse(photos, (p) => send("video:progress", { phase: "faces", done: p.done, total: photos.length })); } catch { recs = null; }
    }
    const idx = photos.map((_, i) => i), sel = selectBest(photos, mets, recs, Math.max(1, count));
    return { ok: true, picked: sel.picked.map((i) => photos[i].path), nearCopies: sel.nearCopies, facesUsed: !!recs,
      focus: Object.fromEntries(photos.map((p, i) => [p.path, recs ? focusOf(recs[i]) : null])),
      blurry: mets.filter((m) => m && !m.error && m.sharp < 40).length, total: photos.length };
  } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
  finally { w.close(); }
});

ipcMain.handle("music:search", async (_e, o) => { try { return { ok: true, ...(await (o.source === "songs" ? music.searchSongs(o) : music.search(o))) }; } catch (e) { console.error("music search:", e && e.cause ? e.cause : e); return { ok: false, error: /fetch failed/.test(String(e.message)) ? "Couldn't reach the music service. Check your internet connection." : String(e.message || e) }; } });
ipcMain.handle("music:get", async (_e, track) => {
  try { const file = await music.download(track, musicDir()); return { ok: true, file, beat: await analyseBeats(file) }; }
  catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
});
ipcMain.handle("music:file", async () => {
  const r = await dialog.showOpenDialog(win, { title: "Choose a music file", properties: ["openFile"], filters: [{ name: "Audio", extensions: ["mp3", "m4a", "aac", "wav", "flac", "ogg", "opus"] }] });
  if (r.canceled) return null;
  try { return { ok: true, file: r.filePaths[0], name: path.basename(r.filePaths[0]), beat: await analyseBeats(r.filePaths[0]) }; } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
});
ipcMain.handle("video:saveAs", async (_e, name) => {
  const r = await dialog.showSaveDialog(win, { title: "Save video", defaultPath: path.join(app.getPath("videos"), name || "Photo video.mp4"), filters: [{ name: "MP4 video", extensions: ["mp4"] }] });
  return r.canceled ? null : r.filePath;
});
ipcMain.handle("video:cancel", () => { if (vidAbort) vidAbort.abort(); });
ipcMain.handle("video:render", async (_e, o) => {
  const items = o.clips.filter((c) => isAllowed(c.path));
  if (!items.length) return { ok: false, error: "No photos to use." };
  const tmp = await fs.promises.mkdtemp(path.join(os.tmpdir(), "psprep-"));
  const ac = new AbortController(); vidAbort = ac;
  const w = new Workers(); 
  try {
    const { W, H } = video.frameSize(o.aspect, o.quality), big = (v) => Math.round((v * 1.3) / 2) * 2;
    w.open();
    const prepped = await w.map(items, (c, i) => ({ type: "prep", path: c.path, outW: big(W), outH: big(H), focus: c.focus || null, mode: o.fit, out: path.join(tmp, `p${i}.jpg`) }),
      (d) => send("video:progress", { phase: "prep", done: d, total: items.length }));
    w.close();
    const bad = prepped.findIndex((p) => p.error); if (bad >= 0) throw new Error("Couldn't read " + path.basename(items[bad].path) + ": " + prepped[bad].error);
    const clips = [];
    for (let i = 0; i < items.length; i++) clips.push({ file: prepped[i].out, capPng: await dataUrlToFile(items[i].cap, path.join(tmp, `c${i}.png`)) });
    const titlePng = await dataUrlToFile(o.title, path.join(tmp, "title.png"));
    let out = o.out;
    if (o.quality === "preview") { out = path.join(dataDir(), "preview", "preview-" + Date.now() + ".mp4"); await fs.promises.mkdir(path.dirname(out), { recursive: true }); for (const f of await fs.promises.readdir(path.dirname(out))) if (f !== path.basename(out)) fs.promises.unlink(path.join(path.dirname(out), f)).catch(() => {}); }
    const r = await video.render({ ...o, clips, titlePng, out }, { signal: ac.signal, onProgress: (p) => send("video:progress", { phase: "render", p }) });
    videoFiles.add(path.resolve(out));
    if (o.quality !== "preview" && o.credit) { try { await fs.promises.writeFile(out.replace(/\.mp4$/i, "") + " - music credits.txt", "Music credits (required by the licence):\n\n" + o.credit + "\n"); } catch {} }
    return { ok: true, ...r };
  } catch (e) { return { ok: false, error: String((e && e.message) || e), cancelled: ac.signal.aborted }; }
  finally { w.close(); vidAbort = null; fs.promises.rm(tmp, { recursive: true, force: true }).catch(() => {}); }
});
