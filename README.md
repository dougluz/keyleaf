# <img src="public/leaf.svg" width="34" alt=""> Keyleaf

**Practice piano with your own sheet music.** Import a printed PDF or MusicXML score, listen to it, and play along at your own tempo. Loop a few notes, isolate one hand, or connect a MIDI keyboard and let the score wait for you.

[Quick start](#quick-start) · [PDF recognition](#pdf-recognition) · [Practice controls](#practice-controls) · [Piano sample credits](#piano-sample-credits)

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

Select **Open app** or bookmark [the practice player](http://localhost:5173/practice/) to return to your library. MusicXML playback and PDF viewing work immediately. To turn a printed PDF into playable notes, set up recognition below.

## PDF recognition

On **Ubuntu x86-64**, run this once from the project directory. The script needs Bash, curl, sha256sum, and dpkg-deb. It verifies and extracts Audiveris 5.11.0 and English OCR data into the ignored `.local/` directory.

```sh
npm run setup:omr
```

On other systems, install [Audiveris](https://github.com/Audiveris/audiveris/releases/tag/5.11.0) separately. Before starting Keyleaf, set `AUDIVERIS_BIN` to its executable and `TESSDATA_PREFIX` to the directory containing the full [English OCR data](https://github.com/tesseract-ocr/tessdata/blob/main/eng.traineddata).

1. Choose **Import a score** on the home page or **Import PDF** in the player. Drop in a file, check its title, and select **Save to library**.
2. Keep the tab open during recognition. You can view the original, use the metronome, or practice another piece. If recognition stops, reopen the saved PDF and choose **Read notes**.
3. Compare **Original PDF** with **Follow notes**. Clear, printed scores work best. Note pitches, rhythms, slurs, and tempo markings can be misread. To correct a transcription, switch to the original and select **Attach MusicXML**.

If you already have a partwise MusicXML file (`.musicxml`, `.xml`, or compressed `.mxl`), import it directly to skip recognition. Scores with multiple recognized movements have a part selector.

### Your library and files

Keyleaf stores the library in IndexedDB for the current browser profile and site address. **Keep your original files.** Clearing site data removes the library. Switching browsers, hosts, or ports opens a different library.

The local Express server processes one PDF at a time, up to 50 MB and 15 minutes per attempt. It removes temporary files after conversion. An identical PDF can reuse a saved automatic transcription. Keyleaf checks the file size and SHA-256 digest first. Manually attached corrections stay with their own library entry. **Read notes** always runs recognition again.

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

The home page and player share one React project, Vite build, and Express server. Vite engraves the demo at build time, so the home page can play the study without downloading the full Verovio engine. Both pages use the same playback, notation, and keyboard components.

Run `npm run dev` for development or `npm run build` followed by `npm start` for the production build. Both serve the recognition endpoint on the loopback interface. Set `PORT` to change the default port. On multicore machines, Audiveris can process groups of staves in parallel while preserving page order. Set `KEYLEAF_OMR_PARALLEL=0` to use the Audiveris defaults.

### Tests and benchmarks

```sh
npm test
```

With the server running, use a second terminal for the Chrome checks. Set `APP_URL` if you changed the server address. The PDF check needs a short, readable score and a working Audiveris setup.

```sh
npm run smoke
TEST_PDF=/path/to/score.pdf npm run smoke
npm run bench:import -- /path/to/score.pdf /path/to/piece.mxl
```

The smoke test covers the demo, import shortcut, playback, loops, hand selection, simulated MIDI input, and library persistence. The benchmark measures import submission through the first rendered playhead, including storage and engraving. It excludes startup and file selection.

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
