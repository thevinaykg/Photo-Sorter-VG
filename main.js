"use strict";
const { app, BrowserWindow, ipcMain, dialog, shell, protocol, net } = require("electron");
const path = require("path");
const fs = require("fs");
const { pathToFileURL } = require("url");
const { scanFolder } = require("./lib/scan");
const { runSort, undoSort } = require("./lib/sort");
const { listDrives } = require("./lib/drives");
const { ensureModels } = require("./lib/models");
const { FacePool, faceThumb } = require("./lib/face-pool");

// One origin for the UI, the workers and the photo files, so workers can fetch what they need.
protocol.registerSchemesAsPrivileged([{ scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } }]);

let win, cancelScan = false, cancelSort = false;
const allowedRoots = new Set(); // photos can only be read from folders the user picked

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
