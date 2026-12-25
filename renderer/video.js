"use strict";
/* Video Maker screen. The heavy work (picking photos, cutting frames, ffmpeg) runs in the main process; this file is the interface. */
(() => {
const api = window.sorter, dlg = $("#vmDlg");
const STY = {
  punchy: { name: "Punchy", note: "Fast cuts, slides and zooms, a kick on every beat. Made for Shorts and Reels.", per: 1.6 },
  dreamy: { name: "Dreamy", note: "Slow dissolves, warm colour, soft edges.", per: 3 },
  clean: { name: "Clean", note: "Simple fades and a gentle pulse. Good for slideshows.", per: 2.6 },
  retro: { name: "Retro", note: "Film grain, colour fringing, pixel and slice transitions.", per: 1.8 },
};
const V = { items: [], aspect: "9:16", len: 30, fit: "crop", style: "punchy", music: null, q: "", page: 1, pages: 1, busy: false, audio: null, playing: null, last: null };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const CHIPS = {
  free: ["Upbeat", "Cinematic", "Lofi", "Piano", "Indian classical", "Sitar", "Tabla", "Bhangra"],
  songs: ["Bollywood", "Hindi romantic", "Hindi dance", "Punjabi", "Arijit Singh", "Retro Bollywood", "Bollywood party"],
};
const NOTE = {
  free: "Free to use: tracks whose licence allows commercial use and remixing, so they are safe on YouTube and Instagram. Some need a credit line, saved next to your video.",
  songs: "Commercial songs. Apple provides 30 second previews for listening and choosing; the app uses the preview for your Quick preview only. To export, attach your own copy of the song that you have the rights to use. Instagram and YouTube often mute, block or claim videos that use commercial songs, so check before you post.",
};
V.src = "free";
function paintSrc() {
  $("#vmSrcNote").textContent = NOTE[V.src];
  $("#vmQ").placeholder = V.src === "free" ? "Search free music: upbeat, piano, lofi…" : "Search songs: movie, singer, mood…";
  const c = $("#vmChips"); c.replaceChildren();
  CHIPS[V.src].forEach((t) => { const b = document.createElement("button"); b.type = "button"; b.className = "btn ghost sm"; b.textContent = t; b.addEventListener("click", () => { $("#vmQ").value = t; search(1); }); c.append(b); });
}
function setOpen(open) {
  $("#vmResWrap").classList.toggle("closed", !open); $("#vmResWrap").inert = !open;
  const t = $("#vmToggle"); t.setAttribute("aria-expanded", open); $("span", t).textContent = open ? "Hide results" : "Show results";
}
$("#vmToggle").addEventListener("click", () => setOpen($("#vmToggle").getAttribute("aria-expanded") !== "true"));

/* ---- styles list ---- */
Object.entries(STY).forEach(([k, s], i) => {
  const l = document.createElement("label"); l.className = "vstyle";
  l.innerHTML = `<input type="radio" name="vmStyle" value="${k}"${i === 0 ? " checked" : ""}><b></b><small></small>`;
  $("b", l).textContent = s.name; $("small", l).textContent = s.note; $("#vmStyles").append(l);
});
$$("input[name=vmStyle]").forEach((r) => r.addEventListener("change", () => { V.style = r.value; }));
const seg = (name, fn) => $$(`input[name=${name}]`).forEach((r) => r.addEventListener("change", () => { fn(r.value); requestAnimationFrame(() => moveThumb(r.closest(".seg"))); }));
seg("vmAspect", (v) => { V.aspect = v; $("#vmFrame").dataset.a = v; });
seg("vmLen", (v) => { V.len = +v; });
seg("vmFit", (v) => { V.fit = v; faceNote(); });
seg("vmSrc", (val) => { V.src = val; paintSrc(); $("#vmResults").replaceChildren(); $("#vmResHead").hidden = true; $("#vmMore").hidden = true; $("#vmMusicMsg").textContent = ""; });
const paintSegs = () => $$("#vmDlg .seg").forEach((s) => moveThumb(s));

/* ---- opening and closing ---- */
async function open() {
  $("#vmLib").hidden = !(S.items && S.items.length);
  if (!$("#vmLib").hidden) $("#vmLib").textContent = `Use the ${fmt(S.items.length)} scanned photos`;
  try { const k = JSON.parse((await api.storeRead("openverse.json")) || "{}"); $("#ovId").value = k.id || ""; $("#ovSecret").value = k.secret || ""; } catch { /* none saved */ }
  dlg.showModal(); requestAnimationFrame(paintSegs); faceNote(); paintSrc(); refresh();
}
function close() { stopPreview(); dlg.close(); }
$("#vmBtn").addEventListener("click", open); $("#vmClose").addEventListener("click", close);
dlg.addEventListener("close", () => { stopPreview(); $("#vmBtn").focus({ preventScroll: true }); });
dlg.addEventListener("cancel", (e) => { if (V.busy) { e.preventDefault(); } });

/* ---- photos ---- */
function addItems(list) {
  const seen = new Set(V.items.map((i) => i.path));
  list.forEach((i) => { if (!seen.has(i.path)) { seen.add(i.path); V.items.push(i); } });
  V.items.sort((a, b) => a.date - b.date); refresh();
}
$("#vmAddPhotos").addEventListener("click", async () => {
  const p = await api.pickPhotos({ title: "Choose photos for the video" }); if (!p.length) return;
  msg("Reading photo dates…"); addItems(await api.videoAddPhotos(p)); msg("");
});
$("#vmAddFolders").addEventListener("click", async () => { msg("Looking through the folders…"); addItems(await api.videoAddFolders()); msg(""); });
$("#vmLib").addEventListener("click", () => addItems(S.items.filter((i) => !i.heic).map((i) => ({ path: i.path, name: i.name, size: i.size, mtime: i.mtime, w: i.w, h: i.h, date: i.date, year: i.year, month: i.month, city: i.city, country: i.country }))));
$("#vmClear").addEventListener("click", () => { V.items = []; refresh(); });
function refresh() {
  const n = V.items.length, th = $("#vmThumbs"); th.replaceChildren();
  $("#vmClear").hidden = !n;
  $("#vmCount").textContent = n ? `${fmt(n)} ${n === 1 ? "photo" : "photos"} selected, from ${new Date(V.items[0].date).getFullYear()}${new Date(V.items[n - 1].date).getFullYear() !== new Date(V.items[0].date).getFullYear() ? " to " + new Date(V.items[n - 1].date).getFullYear() : ""}.` : "Add photos, one or more folders, or the folder you scanned. Folders include their subfolders.";
  const step = Math.max(1, Math.floor(n / 24)); // a spread across the whole selection, not just the first ones
  for (let i = 0, c = 0; i < n && c < 23; i += step, c++) { const im = new Image(); im.alt = ""; im.loading = "lazy"; im.src = photoURL(V.items[i].path); th.append(im); }
  if (n > 24) { const m = document.createElement("span"); m.className = "more"; m.textContent = "+" + fmt(n - 23); th.append(m); }
  $("#vmPreview").disabled = $("#vmExport").disabled = !n || V.busy;
}
function faceNote() {
  const el = $("#vmFaceNote"); el.textContent = "";
  if (V.fit !== "crop") return;
  el.textContent = "Smart crop keeps faces in frame when the face model from Person sorting is installed. Without it, it keeps the most eye-catching part of each photo.";
}
const msg = (t, err) => { const m = $("#vmMsg"); m.textContent = t || ""; m.classList.toggle("err", !!err); };
const bar = (p) => { $("#vmBar").style.transform = `scaleX(${Math.max(0, Math.min(1, p))})`; };

/* ---- music ---- */
const keys = () => ({ id: $("#ovId").value.trim(), secret: $("#ovSecret").value.trim() });
["#ovId", "#ovSecret"].forEach((s) => $(s).addEventListener("change", () => api.storeWrite("openverse.json", JSON.stringify(keys()))));
function stopPreview() { if (V.audio) { V.audio.pause(); V.audio = null; } if (V.playing) { V.playing.setAttribute("aria-label", V.playing.dataset.label); V.playing.innerHTML = PLAY; V.playing = null; } }
const PLAY = '<svg class="i" aria-hidden="true"><use href="#i-play"/></svg>', PAUSE = '<svg class="i" aria-hidden="true"><use href="#i-pause"/></svg>';
const mmss = (s) => (s == null ? "" : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`);
const cache = new Map();
async function search(page) {
  const q = $("#vmQ").value.trim(); if (!q) { $("#vmQ").focus(); return; }
  V.q = q; V.page = page; $("#vmMusicMsg").textContent = "Searching…";
  const ck = V.src + "|" + q.toLowerCase() + "|" + page;
  let r = cache.get(ck); if (!r) { r = await api.musicSearch({ q, page, creds: keys(), source: V.src }); if (r.ok) cache.set(ck, r); }
  if (!r.ok) { $("#vmMusicMsg").textContent = r.error; return; }
  V.pages = r.pages; const ul = $("#vmResults"); if (page === 1) ul.replaceChildren();
  $("#vmMusicMsg").textContent = r.tracks.length || page > 1 ? "" : `Nothing found for “${q}”. Try a simpler word like “piano”${V.src === "songs" ? " or a singer’s name" : " or “happy”"}.`;
  $("#vmResHead").hidden = !(r.tracks.length || page > 1); $("#vmResCount").textContent = `${fmt(r.total)} ${V.src === "songs" ? "songs" : "tracks"} for “${q}”`; setOpen(true);
  r.tracks.forEach((t) => {
    const li = document.createElement("li"); li.className = "trk";
    const pb = document.createElement("button"); pb.type = "button"; pb.className = "pl"; pb.dataset.label = `Play ${t.title}`; pb.setAttribute("aria-label", pb.dataset.label); pb.innerHTML = PLAY;
    pb.addEventListener("click", () => {
      if (V.playing === pb) { stopPreview(); return; }
      stopPreview(); const a = new Audio(t.url); V.audio = a; V.playing = pb; pb.setAttribute("aria-label", `Pause ${t.title}`); pb.innerHTML = PAUSE;
      a.addEventListener("ended", stopPreview); a.addEventListener("error", () => { stopPreview(); $("#vmMusicMsg").textContent = "That preview couldn’t be played."; }); a.play().catch(() => stopPreview());
    });
    const info = document.createElement("div"); const b = document.createElement("b"), s = document.createElement("small");
    b.textContent = t.title; s.textContent = [t.artist, t.album, mmss(t.seconds), t.previewOnly ? "30 s preview" : t.license + (t.needsCredit ? " · credit required" : "")].filter(Boolean).join(" · "); info.append(b, s);
    const use = document.createElement("button"); use.type = "button"; use.className = "btn ghost sm"; use.textContent = "Use"; use.addEventListener("click", () => pick(t, use));
    if (t.thumb) { const a = new Image(); a.className = "art"; a.alt = ""; a.src = t.thumb; li.style.gridTemplateColumns = "44px 44px minmax(0,1fr) auto"; li.append(pb, a, info, use); } else li.append(pb, info, use);
    ul.append(li);
  });
  $("#vmMore").hidden = page >= V.pages;
}
$("#vmSearchForm").addEventListener("submit", (e) => { e.preventDefault(); search(1); });
$("#vmMoreBtn").addEventListener("click", () => search(V.page + 1));
async function pick(t, btn) {
  stopPreview(); btn.disabled = true; btn.textContent = "Getting…"; $("#vmMusicMsg").textContent = "Downloading the track and finding its beat…";
  const r = await api.musicGet(t); btn.disabled = false; btn.textContent = "Use";
  if (!r.ok) { $("#vmMusicMsg").textContent = r.error; return; }
  setMusic({ file: r.file, beat: r.beat, title: t.title, artist: t.artist, credit: t.needsCredit ? t.credit : "", license: t.license, previewOnly: !!t.previewOnly });
  $("#vmMusicMsg").textContent = ""; setOpen(false);
}
$("#vmOwn").addEventListener("click", async () => {
  $("#vmMusicMsg").textContent = ""; const r = await api.musicFile(); if (!r) return;
  if (!r.ok) { $("#vmMusicMsg").textContent = r.error; return; }
  setMusic({ file: r.file, beat: r.beat, title: r.name, artist: "", credit: "", license: "your file", own: true });
  $("#vmMusicMsg").textContent = "Make sure you have the right to use that music where you publish the video.";
});
function setMusic(m) {
  V.music = m; const box = $("#vmPicked"); box.hidden = !m; box.replaceChildren(); if (!m) return;
  const p = document.createElement("span"); p.className = "pill";
  const bb = m.ownBeat || m.beat; p.textContent = `${m.title}${m.artist ? " · " + m.artist : ""} · ${Math.round(bb.bpm)} BPM${bb.confidence < 0.35 ? " (beat unclear)" : ""}`;
  const x = document.createElement("button"); x.type = "button"; x.className = "btn quiet sm"; x.textContent = "Remove"; x.addEventListener("click", () => setMusic(null));
  box.append(p, " ", x);
  if (m.previewOnly) {
    const n = document.createElement("p"); n.className = "hint"; n.style.margin = "8px 0 0";
    n.textContent = m.ownFile ? "Using your own file for the video." : "This is a 30 second preview. It is used for Quick preview only. To export, attach your own copy of this song.";
    const a = document.createElement("button"); a.type = "button"; a.className = "btn ghost sm"; a.style.marginTop = "8px"; a.textContent = m.ownFile ? "Choose a different file…" : "Attach my file for export…";
    a.addEventListener("click", async () => { const r = await api.musicFile(); if (!r) return; if (!r.ok) { $("#vmMusicMsg").textContent = r.error; return; } m.ownFile = r.file; m.ownBeat = r.beat; setMusic(m); });
    box.append(n, a);
  }
  if (m.credit) { const n = document.createElement("p"); n.className = "hint"; n.style.margin = "8px 0 0"; n.textContent = "This licence requires credit. The credit line is saved in a text file next to your video; paste it into the video description."; box.append(n); }
}

/* ---- text pictures (drawn here so any installed font works) ---- */
function textPng(text, W, H, kind) {
  const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d");
  const land = W > H, size = Math.round(H * (kind === "title" ? (land ? 0.11 : 0.062) : (land ? 0.06 : 0.036)));
  g.font = `700 ${size}px "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
  const words = text.split(/\s+/), lines = [], max = W * 0.84; let cur = "";
  words.forEach((w) => { const t = cur ? cur + " " + w : w; if (g.measureText(t).width > max && cur) { lines.push(cur); cur = w; } else cur = t; }); lines.push(cur);
  const y0 = (kind === "title" ? H * 0.15 : H * 0.88) - ((lines.length - 1) * size * 1.15) / 2;
  g.shadowColor = "rgba(0,0,0,.6)"; g.shadowBlur = size * 0.35; g.shadowOffsetY = size * 0.06; g.fillStyle = "#fff";
  lines.forEach((l, i) => g.fillText(l, W / 2, y0 + i * size * 1.15));
  return c.toDataURL("image/png");
}
const sizeFor = (aspect, quality) => { const L = quality === "preview" ? 640 : 1920, s = quality === "preview" ? 360 : 1080; return aspect === "16:9" ? [L, s] : aspect === "1:1" ? [s, s] : [s, L]; };
const labelOf = (it) => { const d = new Date(it.date), when = `${MONTHS[d.getMonth()]} ${d.getFullYear()}`; return it.city ? `${it.city} · ${when}` : when; };

/* ---- making the video ---- */
let off = null;
async function make(quality) {
  if (V.busy || !V.items.length) return;
  let out = null, m = V.music;
  if (m && m.previewOnly) {
    if (m.ownFile) m = { ...m, file: m.ownFile, beat: m.ownBeat, credit: "" };
    else if (quality === "final") { msg("That song is a 30 second preview. Attach your own copy of it (button under the music) to export, or pick a free track.", true); return; }
  }
  if (quality === "final") { out = await api.videoSaveAs(($("#vmTitleTxt").value.trim() || "Photo video").replace(/[\\/:*?"<>|]/g, "") + ".mp4"); if (!out) return; }
  V.busy = true; $("#vmPreview").disabled = $("#vmExport").disabled = true; $("#vmStop").hidden = false; $("#vmDone").textContent = ""; bar(0.02);
  off = api.onVideo((p) => {
    if (p.phase === "look") { msg(`Looking at your photos… ${fmt(p.done)} of ${fmt(p.total)}`); bar((p.done / p.total) * 0.2); }
    else if (p.phase === "faces") { msg(`Finding faces… ${fmt(p.done)} of ${fmt(p.total)}`); bar(0.2 + (p.done / p.total) * 0.15); }
    else if (p.phase === "prep") { msg(`Framing photos… ${fmt(p.done)} of ${fmt(p.total)}`); bar(0.35 + (p.done / p.total) * 0.15); }
    else if (p.phase === "render") { msg(`${quality === "preview" ? "Making the preview" : "Rendering"}… ${Math.round(p.p * 100)}%`); bar(0.5 + p.p * 0.5); }
  });
  try {
    const st = STY[V.style], beatOn = !!m && $("#vmBeatFx").checked;
    const beatInfo = m ? m.beat : null, perClip = st.per;
    const B = beatInfo && beatOn ? Math.max(1, Math.round(perClip / beatInfo.beat)) * beatInfo.beat : perClip;
    const avail = m ? Math.max(6, m.beat.duration - m.beat.offset) : Infinity;
    const target = V.len === 0 ? Infinity : Math.min(V.len, avail);
    let count = Number.isFinite(target) ? Math.max(1, Math.floor((target - 0.5) / B)) : V.items.length;
    if (V.len === 0 && m) count = Math.min(count, Math.max(1, Math.floor((avail - 0.5) / B)));
    let chosen = V.items.slice(), focus = {}, note = "";
    if ($("#vmAi").checked || V.items.length > count) {
      const r = await api.videoPlan({ items: V.items.map((i) => ({ path: i.path, date: i.date, size: i.size, mtime: i.mtime })), count, faces: V.fit === "crop" });
      if (!r.ok) throw new Error(r.error);
      const byPath = new Map(V.items.map((i) => [i.path, i])); chosen = r.picked.map((p) => byPath.get(p)); focus = r.focus;
      note = `Picked ${chosen.length} of ${fmt(V.items.length)} photos${r.nearCopies ? `, skipped ${fmt(r.nearCopies)} near-copies` : ""}${r.facesUsed ? ", framing around faces" : ""}. `;
    } else if (chosen.length > count) chosen = chosen.slice(0, count);
    const [W, H] = sizeFor(V.aspect, quality), capOn = $("#vmCap").checked;
    const title = $("#vmTitleTxt").value.trim();
    const res = await api.videoRender({
      quality, aspect: V.aspect, fit: V.fit, style: V.style, out, secPerClip: perClip, kenburns: $("#vmKb").checked, look: $("#vmLook").value || undefined,
      beat: beatInfo, beatSync: beatOn, pulse: beatOn, flash: beatOn, captions: capOn, title: title ? textPng(title, W, H, "title") : null,
      clips: chosen.map((it) => ({ path: it.path, focus: focus[it.path] || null, cap: capOn ? textPng(labelOf(it), W, H, "cap") : null })),
      music: m ? { file: m.file, offset: beatInfo.offset } : null, credit: m && m.credit ? m.credit : "",
    });
    if (!res.ok) throw new Error(res.cancelled ? "Cancelled." : res.error);
    bar(1); msg(`${note}${quality === "preview" ? "Preview ready." : "Saved."}`);
    const v = $("#vmVideo"); v.hidden = false; $("#vmPh").hidden = true; v.src = "app://local/video?p=" + encodeURIComponent(res.out) + "&t=" + Date.now(); v.play().catch(() => {});
    V.last = res.out;
    const done = $("#vmDone"); done.replaceChildren(document.createTextNode(`${Math.round(res.seconds)} seconds. `));
    if (quality === "final") { const a = document.createElement("a"); a.className = "lnk"; a.tabIndex = 0; a.role = "button"; a.textContent = "Show in folder"; const go = () => api.reveal(res.out); a.addEventListener("click", go); a.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } }); done.append(a); if (m && m.credit) done.append(document.createTextNode(" · music credit saved beside it")); }
    if (res.warnings && res.warnings.length) done.append(document.createTextNode(" " + res.warnings.join(" ")));
    announce(quality === "preview" ? "Preview ready" : "Video saved");
  } catch (e) { msg(String(e.message || e), true); bar(0); }
  finally { if (off) off(); off = null; V.busy = false; $("#vmStop").hidden = true; refresh(); }
}
$("#vmPreview").addEventListener("click", () => make("preview"));
$("#vmExport").addEventListener("click", () => make("final"));
$("#vmStop").addEventListener("click", () => api.videoCancel());
})();
