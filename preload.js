"use strict";
const { contextBridge, ipcRenderer } = require("electron");
const on = (ch, cb) => { const h = (_e, p) => cb(p); ipcRenderer.on(ch, h); return () => ipcRenderer.removeListener(ch, h); };
contextBridge.exposeInMainWorld("sorter", {
  env: () => ipcRenderer.invoke("env"),
  drives: () => ipcRenderer.invoke("drives"),
  pickFolder: (o) => ipcRenderer.invoke("pickFolder", o),
  scan: (o) => ipcRenderer.invoke("scan", o),
  cancelScan: () => ipcRenderer.invoke("scan:cancel"),
  freeSpace: (d) => ipcRenderer.invoke("freeSpace", d),
  sort: (o) => ipcRenderer.invoke("sort", o),
  cancelSort: () => ipcRenderer.invoke("sort:cancel"),
  undo: (f) => ipcRenderer.invoke("undo", f),
  storeRead: (n) => ipcRenderer.invoke("store:read", n),
  storeWrite: (n, t) => ipcRenderer.invoke("store:write", n, t),
  storeAppend: (n, t) => ipcRenderer.invoke("store:append", n, t),
  pickPhotos: (o) => ipcRenderer.invoke("pickPhotos", o),
  facesModels: () => ipcRenderer.invoke("faces:models"),
  facesAnalyse: (photos) => ipcRenderer.invoke("faces:analyse", photos),
  faceThumb: (o) => ipcRenderer.invoke("faces:thumb", o),
  onModels: (cb) => on("models:progress", cb),
  onFaces: (cb) => on("faces:progress", cb),
  open: (p) => ipcRenderer.invoke("open", p),
  onScan: (cb) => on("scan:progress", cb),
  onSort: (cb) => on("sort:progress", cb),
});
