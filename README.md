# Photo Sorter

Sorts a folder or USB drive of photos into a new folder structure, by **scene**, **person** or **year**, with a live animation. Everything runs on your computer.

## Run it (Windows, macOS or Linux)

```
npm install
npm start
```

Build a Windows installer and a portable .exe (run this on Windows): `npm run dist` (output in `dist/`).

## How it works

- **Source and destination.** Pick a folder or a detected USB drive (it opens `DCIM` if there is one). Copies go to the destination; originals are never changed unless you pick *Move*.
- **Year.** Reads the date from EXIF, falling back to the file's modified date.
- **Scene.** CLIP (`Xenova/clip-vit-base-patch32`, 8-bit) compares each photo with 12 scene descriptions in `renderer/analyze.js`. The model (about 90 MB) downloads on first use and is cached, after that it works offline.
- **Person.** The Human library finds faces and computes a face descriptor for each. Photos are grouped by the largest face in them. Groups with 3 or more photos become *Person 1, 2…* (rename them in the review step), the rest go to *Other faces*. The models ship inside `node_modules`, so this needs no download. Tune `SIM` and `MIN_FACE` in `renderer/analyze.js`.
- **Review.** Rename, add and remove folders, move photos between folders, add Year/Month subfolders, choose Copy or Move, set exact duplicates aside, rename files by date.
- **Sort.** Files are copied (or moved) while the animation plays. A log is written to the destination, and **Undo** uses it to remove the copies or put moved photos back.

## Limits

- Photos are decoded by Chromium: JPEG, PNG, WebP, GIF, BMP, TIFF and AVIF are analysed. HEIC photos are sorted by date only (they go to *Other* / *Not analysed* in scene and person modes).
- Duplicates are exact byte-for-byte copies only, not look-alikes.
- Videos are left alone.
- Face grouping and scene labels are best-effort. Check the review step before sorting.

## Tests

`python3 test/make-fixtures.py /tmp/fx/photos && node test/pipeline.test.js` runs scan, copy, rename, move and undo on throwaway files.
