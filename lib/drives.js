"use strict";
const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFile } = require("child_process");

function ps(cmd) {
  return new Promise(res => execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", cmd], { timeout: 8000, windowsHide: true }, (e, out) => res(e ? "" : out)));
}
async function listDrives() {
  const out = [];
  const add = async (root, label, size) => {
    const dcim = path.join(root, "DCIM");
    let folder = root;
    try { if ((await fs.promises.stat(dcim)).isDirectory()) folder = dcim; } catch { /* no DCIM */ }
    out.push({ path: folder, root, label: label || path.basename(root) || root, size: size || 0 });
  };
  if (process.platform === "win32") {
    const j = await ps("Get-CimInstance Win32_LogicalDisk | Where-Object { $_.DriveType -eq 2 } | Select-Object DeviceID,VolumeName,Size | ConvertTo-Json -Compress");
    try { const a = [].concat(JSON.parse(j || "[]")); for (const d of a) await add(d.DeviceID + "\\", `${d.VolumeName || "Removable drive"} (${d.DeviceID})`, d.Size); } catch { /* none */ }
  } else {
    const bases = process.platform === "darwin" ? ["/Volumes"] : [`/media/${os.userInfo().username}`, `/run/media/${os.userInfo().username}`, "/media", "/mnt"];
    for (const b of bases) {
      let names = []; try { names = await fs.promises.readdir(b); } catch { continue; }
      for (const n of names) { const p = path.join(b, n); try { if ((await fs.promises.stat(p)).isDirectory() && n !== "Macintosh HD") await add(p, n); } catch { /* skip */ } }
    }
  }
  return out;
}
module.exports = { listDrives };
