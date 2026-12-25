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
- **Person.** Uses InsightFace models run on your CPU through ONNX Runtime: SCRFD finds faces, ArcFace turns each into a 512-number identity. This replaced the earlier, weaker model, which confused people.
  - **One-time download, about 165 MB.** The first time you use Person mode the app fetches the two model files from the InsightFace `buffalo_m` release on GitHub, checks their SHA-256 and stores them in the app data folder. After that it is offline. **These models are licensed for non-commercial research use only** (see the InsightFace licence). Fine for a personal photo library, not for a product.
  - **Strict by default.** A face is matched to a known person only if it is similar enough *and* clearly closer to that person than to anyone else. Anything in between goes to a *Not sure who* folder instead of being guessed. Faces that are tiny, blurry or turned away are never matched. The People screen has a Strict / Balanced / Loose control if you want it to guess more.
  - **People are remembered.** Each person is stored as up to 12 varied sample faces (`people-v2.json` in the app data folder; `faces-v3.jsonl` is the per-photo cache). Teach a person with 3 to 10 clear photos of them: photos where the face disagrees with the rest are dropped. Adding more photos of an existing person strengthens that person. **People taught in the earlier version are not carried over; teach them again.**
  - **Speed.** 2 to 4 face workers run in separate processes. Results are cached, so sorting the same photos again skips the analysis.
  - Unknown faces that appear in 3 or more photos become new people ("Person 3"...); fewer go to *Other faces*. A photo with several people goes to the folder of the biggest face. Thresholds are in `renderer/analyze.js` (`STRICT`, `faceOk`).
- **Photo quality (optional, off by default).** In the review step you can set aside *Low quality* photos (blurry or very dark) and *Similar shots* (near-duplicates taken within minutes of each other; the sharpest one of each group stays in place). These go into `_Review/` folders and nothing is deleted. The blur and darkness cut-offs are fixed numbers (`BLUR_BELOW`, `DARK_BELOW` in `renderer/app.js`) that have not been tuned on a large real library; check the folder before deleting anything.
- **Location.** Reads the GPS position stored in each photo and names the nearest city on this computer (GeoNames `cities1000` via the `all-the-cities` package, CC BY 4.0, no internet needed). Folders are "City, Country". Photos without GPS borrow the place of a GPS photo taken within 3 hours; the rest go to *No location*. The table lists towns of 1,000+ people and picks the closest one, weighted towards bigger places, so a photo in a suburb can land under the suburb or the nearby city, and an address is never shown. Rename or merge folders in the review step (select photos and move them).
- **Folder plan.** The maximize button in the folder plan's top-right corner (or Esc to close) shows all folders in a wide grid.
- **Video Maker** (Video button, top right). Makes a Shorts/Reels (9:16), YouTube (16:9) or square video from photos, folders or your scanned library, entirely on this computer using FFmpeg (bundled by the `ffmpeg-static` package).
  - **Picking photos:** drops blurry, dark and near-duplicate photos, then takes the best photo from each equal slice of the timeline so the video covers the whole story. Framing keeps faces in view when the Person face model is installed (otherwise the most eye-catching area, or a blurred-edge fit).
  - **Beat sync:** the music's tempo and beat positions are found by signal analysis (not a neural network); cuts land on beats and the picture pulses and flashes in time.
  - **Effects:** four styles (Punchy, Dreamy, Clean, Retro) with Ken Burns motion, FFmpeg transitions, colour looks, grain, vignette, optional title and place/month captions. Text is drawn by the app window, so your installed fonts work.
  - **Music search:** Openverse (api.openverse.org). Only tracks licensed CC0, public domain, CC BY or CC BY-SA are requested, which allow commercial use and remixing, so they can be used on YouTube and Instagram. CC BY and CC BY-SA need credit: a "music credits" text file is written next to the exported video. Anonymous Openverse use is limited to **10 searches a day**; free API keys (Search limits section in the panel) raise it. Or pick your own audio file, which is your responsibility to have rights for.
  - **Bollywood & Hindi songs:** the music panel has a second source that searches commercial songs through Apple's public iTunes Search API (India storefront). It returns official 30 second previews, which the app uses for listening and for the *Quick preview* only. To export, attach your own legally obtained copy of the song (button under the music). Nothing is scraped and no unofficial download source is used. Instagram and YouTube often mute, block or claim videos with commercial songs. Quick-search chips (Bollywood, Hindi romantic, Punjabi, singers…) and, for the free source, Indian styles (Indian classical, Sitar, Tabla, Bhangra) are provided. Search results collapse and expand with the Hide/Show results button.
- **Review.** Rename, add and remove folders, move photos between folders, add Year/Month subfolders, choose Copy or Move, set exact duplicates aside, rename files by date.
- **Sort.** Files are copied (or moved) while the animation plays. A log is written to the destination, and **Undo** uses it to remove the copies or put moved photos back.

## Limits

- Photos are decoded by Chromium: JPEG, PNG, WebP, GIF, BMP, TIFF and AVIF are analysed. HEIC photos are sorted by date only (they go to *Other* / *Not analysed* in scene and person modes).
- Duplicates are exact byte-for-byte copies only, not look-alikes.
- Videos are left alone.
- Previews are decoded at reduced size straight from the original, which is why scanning thousands of photos is quick.
- Face matching, quality flags and scene labels are best-effort. Check the review step before sorting.

## Tests

`python3 test/make-fixtures.py /tmp/fx/photos && node test/pipeline.test.js` runs scan, copy, rename, move and undo on throwaway files.
