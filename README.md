# <img src="public/leaf.svg" width="34" alt=""> Keyleaf

**Practice piano with your own sheet music.** Read a PDF or play a MusicXML score at your own tempo. Loop a few notes, isolate one hand, or connect a MIDI keyboard and let the score wait for you.

[Quick start](#quick-start) · [PDF recognition](#pdf-recognition) · [Practice controls](#practice-controls) · [Offline MVP board](docs/roadmap.md) · [Piano sample credits](#piano-sample-credits)

![Keyleaf home page with the playable Moonlight Sonata study, scrolling notation, tempo control, and piano keyboard](docs/images/home.png)

## Quick start

Use Git, Node.js with npm, and a modern browser. Keyleaf has been tested with Node.js 25 and Chrome.

```sh
git clone https://github.com/dougluz/keyleaf.git
cd keyleaf
npm ci
npm run build
npm start
```

Open [localhost:5173](http://localhost:5173/) and select **Play demo** to try the nine-measure opening study of Beethoven’s *Moonlight Sonata*. Drag the score, change the tempo, or play the on-screen keys. The demo leaves your saved piece and tempo alone.

Select **My library** on the home page or in the player, or bookmark [your library](http://localhost:5173/practice/#library). Choose **Import a score** on the home page or **Import score** in the player. Pick or drop a file, check the title, optionally enter the composer, and select **Save to library**. No account is needed.

Saving a score, opening it again and reconnecting never upload your files. Partwise MusicXML (`.musicxml`, `.xml`, or compressed `.mxl`) opens in the player. A PDF opens for reading. For playback, choose **Attach MusicXML** to add notes from your device or use the optional recognition server below.

## Install and practice offline

Open a production build over HTTPS or on localhost. Wait for **Ready offline** below the home page buttons or in **My library**. In a supported browser, choose **Install** or **Add to Home Screen** to launch directly into practice. If setup is interrupted, reconnect and select **Retry**.

After setup, you can reopen the app, view PDFs, import MusicXML, attach it to a PDF and practice saved transcriptions without a connection. New PDF recognition still needs a reachable server. The app cache contains the player and its assets. Keep your original scores separately.

An update waits until all Keyleaf tabs and app windows close. If a download fails, the previous version remains available. Use separate ports for development and production so the installed worker does not serve a production build during development.

## PDF recognition

On **Ubuntu x86-64**, run this once from the project directory. The script needs Bash, curl, sha256sum, and dpkg-deb. It verifies and extracts Audiveris 5.11.0 and English OCR data into the ignored `.local/` directory.

```sh
npm run setup:omr
```

On other systems, install [Audiveris](https://github.com/Audiveris/audiveris/releases/tag/5.11.0) separately. Before starting Keyleaf, set `AUDIVERIS_BIN` to its executable and `TESSDATA_PREFIX` to the directory containing the full [English OCR data](https://github.com/tesseract-ocr/tessdata/blob/main/eng.traineddata).

Keyleaf checks whether the server can run the Audiveris executable and read `eng.traineddata`. Set `KEYLEAF_OMR=0` to disable recognition even on a configured server. When offline or unavailable, **Read notes** stays hidden and **Attach MusicXML** still works.

1. Open a saved PDF and choose **Read notes**. Check the server address and select **Send PDF** to transmit the PDF for recognition. **Cancel** leaves it on your device.
2. Keep the tab open during recognition. You can view the original, use the metronome, or practice another piece. Canceling after sending stops waiting for the result. If you cancel, lose the connection or receive unreadable notes, the PDF and previous notes stay intact. To try again, open **Original PDF** and choose **Read notes**.
3. Compare **Original PDF** with **Follow notes**. Clear, printed scores work best. Note pitches, rhythms, slurs, and tempo markings can be misread. To correct a transcription, switch to the original and select **Attach MusicXML**.

Scores with multiple recognized movements have a part selector.

### Your library and files

Keyleaf stores the library in IndexedDB for the current browser profile and site address. **Keep a separate backup.** Clearing site data can remove the library even if your browser granted persistent storage. Switching browsers, hosts, or ports opens a different library.

**My library** ([desktop](docs/images/library.png) · [phone](docs/images/library-mobile.png)) opens a full page that works offline. Search by title or composer, filter by **Playable** or **PDF only**, and sort by date, title or composer. Select a score to practice it. **Back to practice** returns to your current movement and position.

Use the pencil to edit a title or composer. The trash can asks for confirmation before deleting a score and its saved files. On phones, tap **…** beside a score to see downloads, edit and delete. Keyleaf remembers the last piece you opened and the tempo you set for each piece.

Use the download button next to a score to save its original file. PDFs with attached corrections have separate downloads for the PDF and the attachment. Older imports that only kept decoded notes offer a MusicXML copy. Keyleaf cannot recover the original compressed file from that copy.

The Express server processes one PDF at a time, up to 50 MB and 15 minutes per attempt. It removes temporary files after conversion. Importing an identical PDF can reuse a saved automatic transcription offline. Keyleaf checks the file size and SHA-256 digest first. Manually attached corrections stay with their own library entry.

### Back up or restore a library

1. In **My library**, open [**Backup & restore**](docs/images/backup-desktop.png) and choose **Download backup**. Keep the ZIP in a safe place. Anyone with the file can read it.
2. On the destination device, open Keyleaf once and wait for **Ready offline**. You can disconnect before restoring. Go to **My library → Backup & restore → Choose backup** and select the original ZIP.
3. [Review the scores](docs/images/restore-mobile.png) before choosing **Restore**. Keyleaf adds missing scores and skips IDs already present, including entries you edited locally. It also skips identical files with matching notes already in the destination. Separate copies in the source library keep their own IDs and settings when restored into an empty library. Restoring the same ZIP again won’t duplicate them. If the library changes during preview, reload and try again.

The ZIP includes a versioned manifest, available originals, corrections, saved movements, titles, composers and tempos. An empty library also uses the saved last score and keyboard visibility when those preferences are unset. The built-in study is excluded. Backups use no account or upload.

Before writing anything, Keyleaf checks the ZIP and tests playback of every saved MusicXML score and movement. If a check fails, the destination library and preferences stay unchanged.

Keep the original ZIP intact for restore. You can separately extract the files with a ZIP reader. The current in-memory format supports up to 128 MB, 1,000 scores and 5,000 files including the manifest. For larger collections, download individual files from their rows.

## Practice controls

![Right-hand practice with the bass staff dimmed, a passage selected in green, and the next piano key glowing](docs/images/passage.png)

| To practice | What to do |
| --- | --- |
| A difficult passage | Choose **Loop** and drag across the notes or tap the first and last notes. Both endpoints count. Drag the green edges to refine the loop. Choose **Loop** again to clear it. |
| A whole piece | Choose **Loop**, then **Whole song**. Press **Play** if paused. |
| One hand | Choose **Left**, **Right**, or **Both**. On two-staff scores, Keyleaf uses the upper staff for the right hand and the lower staff for the left. Other scores use **All notes**. |
| At a slower tempo | Click the BPM value to enter 20–300. Each piece keeps one steady tempo. Keyleaf checks MusicXML and the first PDF page for a tempo, then defaults to 80 BPM. **Metronome** also works independently. |
| With visual cues | Toggle **Keyboard**. Dark green marks pressed keys and a soft glow shows what comes next. |
| From another measure | Tap a note, drag the score, or scrub the timeline. With the page focused, use the left and right arrow keys to change measures and Space to play or pause. |

### Wait for MIDI

Connect a MIDI keyboard and choose **Connect MIDI** in a browser with Web MIDI support on localhost or HTTPS. Allow access, select a hand, turn on **Wait for MIDI**, and press **Play**.

The cursor waits for the correct pitch and octave. For a chord, hold all required notes together in any order. Release and strike repeated notes again. A loop returns to its first chord after the last one, and disconnecting the keyboard pauses practice.

## Development

The home page and player share one React project, Vite build, and Express server. Vite engraves the demo at build time, so it can play before offline setup downloads the full Verovio engine. Both pages use the same playback, notation, and keyboard components.

Run `npm run dev` for development or `npm run build` followed by `npm start` for the production build. Both serve the recognition endpoint on the loopback interface. Set `PORT` to change the default port. On multicore machines, Audiveris can process groups of staves in parallel while preserving page order. Set `KEYLEAF_OMR_PARALLEL=0` to use the Audiveris defaults.

### Tests and benchmarks

```sh
npm test
```

Run `npm run build` and then `npm run smoke:offline` for the [airplane-mode practice check](docs/roadmap.md#m6). The test prepares two temporary Chrome profiles on the home page and stops its own loopback server. It imports and plays a new exercise, restarts Chrome, transfers a backup to the second profile and checks that the library survives a failed update and a successful retry. Set `AIRPLANE_SCREENSHOTS` to a directory to save desktop and emulated phone screenshots.

Run `npm run smoke:backup` after the build to export and restore using two isolated Chrome profiles with the server stopped. The test compares originals and settings, checks playback after a cold restart and exercises canceled, interrupted and conflicting restores.

With the server running, use a second terminal for the Chrome checks. Set `APP_URL` if you changed the server address. The default smoke run uses a generated PDF and mocks recognition. The optional `TEST_PDF` run and PDF benchmark explicitly send the selected PDF to the server and require a working Audiveris setup.

```sh
npm run smoke
npm run smoke:library
TEST_PDF=/path/to/score.pdf npm run smoke
npm run bench:import -- /path/to/score.pdf /path/to/piece.mxl
```

The smoke test covers the demo, import shortcut, playback, loops, hand selection, simulated MIDI input, library persistence, recognition consent, offline attachment and reuse. The library suite checks migration, original file downloads, concurrent edits, quota failures and blocked storage.

The benchmark measures import submission through the first rendered playhead, including storage, any recognition and engraving. It excludes startup and file selection.

- Set `RUNS` to change the default of three runs per file. The benchmark prints each timing and the median.
- Set `REIMPORT=1` to measure a second copy of each PDF in the same browser profile.
- Set `BASELINE_URL` and `APP_URL` to compare two local builds. The benchmark alternates their order and compares saved MusicXML after removing temporary paths. Matching results establish consistency. Check accuracy against the printed score.

## Piano sample credits

The piano you hear in Keyleaf was recorded by **Alexander Holm** for [Salamander Grand Piano v3](https://archive.org/details/SalamanderGrandPianoV3), released under [Creative Commons Attribution 3.0 Unported (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/).

Keyleaf bundles 30 unmodified MP3 files from the [Tone.js Salamander distribution](https://github.com/Tonejs/audio/tree/efd8296360f9526e379bfbe5c1698ff54d6a1d34/salamander). The player adjusts playback speed to sound the notes between samples. [Attribution travels with the audio files](public/piano/CREDITS.txt).

### Other credits

- [Verovio](https://www.verovio.org/) engraves the notation and provides note timing.
- [PDF.js](https://mozilla.github.io/pdf.js/) displays original PDF pages. [Audiveris](https://github.com/Audiveris/audiveris) runs separately for optical music recognition using [Tesseract data](https://github.com/tesseract-ocr/tessdata).
- The demo is a short practice arrangement of Ludwig van Beethoven’s Piano Sonata No. 14, Op. 27 No. 2, with a sustained ending. The landscape artwork was generated for Keyleaf.
