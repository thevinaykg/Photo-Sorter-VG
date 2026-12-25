"use strict";
// Exercises the real scan -> sort -> undo code on a throwaway folder. Run: node test/pipeline.test.js <fixtures dir>
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { scanFolder } = require("../lib/scan");
const { runSort, undoSort, cleanSegment } = require("../lib/sort");

(async () => {
  const src = process.argv[2] || "/tmp/fx/photos", dest = fs.mkdtempSync(path.join(require("os").tmpdir(), "sorted-"));
  const r = await scanFolder({ root: src });
  console.log(`scan: ${r.items.length} photos, ${r.videos} videos, ${r.heic} heic`);
  assert.equal(r.items.length, 26); assert.equal(r.videos, 1); assert.equal(r.heic, 1);
  assert(r.items.every(i => i.exif || i.heic), "dates come from EXIF");
  assert.equal(r.items.filter(i => i.dupe).length, 1, "one exact duplicate");
  const plan = r.items.map(i => ({ path: i.path, date: i.date, dest: i.dupe ? "_Review/Duplicates" : `${i.year}/${i.year}-${String(i.month + 1).padStart(2, "0")}` }));
  const before = fs.readdirSync(src).length;
  const c = await runSort({ plan, destRoot: dest, mode: "copy", renameByDate: true });
  assert.equal(c.done, 26); assert.equal(c.errors.length, 0);
  assert(fs.existsSync(path.join(dest, "_Review", "Duplicates")));
  const all = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? all(path.join(d, e.name)) : [path.join(d, e.name)]);
  const files = all(dest).filter(f => !f.includes(".photo-sorter-log"));
  assert.equal(files.length, 26); assert(files.some(f => /\d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d\.jpg$/i.test(f)), "renamed by date");
  assert.equal(fs.readdirSync(src).length, before, "originals untouched");
  const u = await undoSort(c.logFile);
  assert.equal(u.restored, 26); assert.equal(all(dest).length, 0, "undo removed every copy"); assert.equal(fs.readdirSync(dest).length, 0, "and empty folders");
  // move + undo
  const mv = path.join(require("os").tmpdir(), "mv-" + Date.now()); fs.cpSync(src, mv, { recursive: true });
  const r2 = await scanFolder({ root: mv });
  const m = await runSort({ plan: r2.items.map(i => ({ path: i.path, date: i.date, dest: "All" })), destRoot: dest, mode: "move", renameByDate: false });
  assert.equal(m.done, 26); assert(!fs.existsSync(r2.items[0].path));
  const u2 = await undoSort(m.logFile); assert.equal(u2.restored, 26); assert(fs.existsSync(r2.items[0].path), "moved photos came back");
  // name safety
  assert.equal(cleanSegment("CON"), "_CON"); assert.equal(cleanSegment('a<b>:c. '), "abc"); assert.equal(cleanSegment("../x"), "x");
  console.log("pipeline ok");
})().catch(e => { console.error(e); process.exit(1); });
