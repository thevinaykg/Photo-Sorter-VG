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
- **Person.** Fast and remembered. Several face workers run in parallel (WebAssembly, no GPU needed). Each photo first gets a cheap face check. Only photos with a clear face get the slower identity step, and only on a tight crop of that face. Results are cached on disk, so sorting the same photos again skips the analysis. On a test set, 60 large photos took about 5 s the first time and under 1 s the second.
  - **People are remembered.** Each person is stored as a few sample faces in the app's data folder (`people.json`, plus `faces-v2.jsonl` as the cache). Name someone once and every later sort recognises them, using that name as the folder. Renaming a person folder in the review step renames them for good.
  - **People screen** (header button): rename, merge people who were split into two, forget someone, or teach a face by choosing 3 to 10 photos of one person.
  - Unknown faces that appear in 3 or more photos become new people ("Person 3"…); fewer go to *Other faces*. A photo with several people goes to the folder of the biggest face. Tune `SIM`, `MIN_PHOTOS` in `renderer/analyze.js` and `MIN_FACE` in `renderer/face-worker.js`.
  - Faces smaller than about 6% of the photo's width (strangers in the background) are ignored.
- **Review.** Rename, add and remove folders, move photos between folders, add Year/Month subfolders, choose Copy or Move, set exact duplicates aside, rename files by date.
- **Sort.** Files are copied (or moved) while the animation plays. A log is written to the destination, and **Undo** uses it to remove the copies or put moved photos back.

## Limits

- Photos are decoded by Chromium: JPEG, PNG, WebP, GIF, BMP, TIFF and AVIF are analysed. HEIC photos are sorted by date only (they go to *Other* / *Not analysed* in scene and person modes).
- Duplicates are exact byte-for-byte copies only, not look-alikes.
- Videos are left alone.
- Previews are decoded at reduced size straight from the original, which is why scanning thousands of photos is quick.
- Face grouping and scene labels are best-effort. Check the review step before sorting.

## Tests

`python3 test/make-fixtures.py /tmp/fx/photos && node test/pipeline.test.js` runs scan, copy, rename, move and undo on throwaway files.
