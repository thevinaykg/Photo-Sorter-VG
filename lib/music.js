"use strict";
// Music search through Openverse (api.openverse.org), an index of openly licensed audio run by the WordPress/Automattic community.
// Only tracks whose licence allows commercial use AND remixing are requested: CC0, public domain, CC BY, CC BY-SA.
// CC BY and CC BY-SA require credit, so the credit text travels with every track and is written beside the finished video.
const fs = require("fs");
const fsp = fs.promises;
const path = require("path");

// Inside the app use Chromium's network stack (it follows the system proxy and certificates); in plain Node, the built-in fetch.
const doFetch = (...a) => { try { const e = require("electron"); if (e && e.net && e.net.fetch) return e.net.fetch(...a); } catch { /* not running in Electron */ } return fetch(...a); };
const API = "https://api.openverse.org/v1";
let token = null;

async function getToken(creds) {
  if (!creds || !creds.id || !creds.secret) return null;
  if (token && token.exp > Date.now() + 60e3 && token.id === creds.id) return token.v;
  const r = await doFetch(API + "/auth_tokens/token/", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: creds.id, client_secret: creds.secret }) });
  if (!r.ok) throw new Error("Openverse rejected the API keys (" + r.status + ").");
  const j = await r.json();
  token = { v: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000, id: creds.id };
  return token.v;
}

const LIC = { cc0: "CC0", pdm: "Public domain", by: "CC BY", "by-sa": "CC BY-SA" };
function credit(t) {
  if (t.attribution) return String(t.attribution).replace(/<[^>]+>/g, "").trim();
  const l = LIC[t.license] ? `${LIC[t.license]}${t.license_version ? " " + t.license_version : ""}` : t.license;
  return `"${t.title}"${t.creator ? " by " + t.creator : ""} (${l})${t.foreign_landing_url ? " " + t.foreign_landing_url : ""}`;
}

async function search({ q, page = 1, creds, signal }) {
  const u = new URL(API + "/audio/");
  u.search = new URLSearchParams({ q, page: String(page), page_size: "20", license_type: "commercial,modification", mature: "false" }).toString();
  const headers = { accept: "application/json" }, t = await getToken(creds);
  if (t) headers.authorization = "Bearer " + t;
  const r = await doFetch(u, { headers, signal });
  if (r.status === 429) throw new Error("Openverse's free limit for anonymous searches has been reached for now. Wait a while, or add free API keys in the music panel.");
  if (!r.ok) throw new Error("Music search failed (" + r.status + ").");
  const j = await r.json();
  return {
    pages: j.page_count || 1, total: j.result_count || 0,
    tracks: (j.results || []).filter((x) => x.url && LIC[x.license]).map((x) => ({
      id: x.id, title: x.title || "Untitled", artist: x.creator || "Unknown", seconds: x.duration ? Math.round(x.duration / 1000) : null, url: x.url,
      license: LIC[x.license] + (x.license_version ? " " + x.license_version : ""), needsCredit: x.license === "by" || x.license === "by-sa", source: x.source || x.provider || "",
      page: x.foreign_landing_url || "", thumb: x.thumbnail || "", genres: (x.genres || []).slice(0, 2), credit: credit(x),
    })),
  };
}

async function download(track, dir, signal) {
  await fsp.mkdir(dir, { recursive: true });
  const ext = (path.extname(new URL(track.url).pathname) || ".mp3").slice(0, 6).replace(/[^.a-z0-9]/gi, "");
  const file = path.join(dir, String(track.id).replace(/[^a-z0-9_-]/gi, "_") + ext);
  if (fs.existsSync(file) && fs.statSync(file).size > 10e3) return file;
  const r = await doFetch(track.url, { signal, redirect: "follow" });
  if (!r.ok) throw new Error("Couldn't download that track (" + r.status + ").");
  const len = +r.headers.get("content-length") || 0;
  if (len > 80e6) throw new Error("That track is too large.");
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length < 10e3) throw new Error("That track downloaded empty.");
  await fsp.writeFile(file + ".part", buf); await fsp.rename(file + ".part", file);
  return file;
}
/**
 * Commercial songs through Apple's public iTunes Search API (country IN storefront). It returns 30 second previews meant for listening
 * and choosing, so these are flagged previewOnly: the app uses them for the quick preview, never for the exported video.
 */
async function searchSongs({ q, signal }) {
  const u = new URL("https://itunes.apple.com/search");
  u.search = new URLSearchParams({ term: q, media: "music", entity: "song", country: "IN", limit: "30" }).toString();
  let r = await doFetch(u, { signal, headers: { accept: "application/json" } });
  if (r.status === 403 || r.status === 429) { await new Promise((ok) => setTimeout(ok, 1200)); r = await doFetch(u, { signal }); }
  if (!r.ok) throw new Error("Song search failed (" + r.status + ").");
  const j = JSON.parse((await r.text()).trim() || "{}");
  return {
    pages: 1, total: j.resultCount || 0,
    tracks: (j.results || []).filter((x) => x.previewUrl).map((x) => ({
      id: "it" + x.trackId, title: x.trackName, artist: x.artistName, album: x.collectionName || "", seconds: x.trackTimeMillis ? Math.round(x.trackTimeMillis / 1000) : null,
      url: x.previewUrl, license: "Commercial song, 30 s preview only", needsCredit: false, previewOnly: true, source: "Apple Music preview",
      page: x.trackViewUrl || "", thumb: x.artworkUrl60 || x.artworkUrl100 || "", genres: x.primaryGenreName ? [x.primaryGenreName] : [], credit: "",
    })),
  };
}
module.exports = { search, searchSongs, download };
