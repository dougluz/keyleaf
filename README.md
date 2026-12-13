<img src="public/leaf.svg" width="52" alt="">

# Keyleaf

A local piano practice app. Open the included nine-measure study of Beethoven’s *Moonlight Sonata*, or import a printed PDF or partwise MusicXML file. Playback follows a scrolling grand staff. The keyboard uses darker green for pressed keys and a soft green glow for the next notes.

## Run

Use a current Node.js release (tested with Node 25), npm and Chrome. On Ubuntu x86-64, the setup script uses Bash, curl, sha256sum and dpkg-deb. It downloads and verifies Audiveris 5.11.0 and English OCR data under the project’s ignored `.local` directory. No system-wide installation is needed.

```sh
npm ci
npm run setup:omr
npm run build
npm start
```

Open [localhost:5173](http://localhost:5173). Set `PORT` to change the loopback port. For development, use `npm run dev` in place of build and start. Both commands include the recognition endpoint. A static build alone supports MusicXML and PDF viewing.

On other platforms, install [Audiveris](https://github.com/Audiveris/audiveris/releases/tag/5.11.0) separately. Set `AUDIVERIS_BIN` to its executable and `TESSDATA_PREFIX` to the directory containing the full English trained data. These overrides also work on Linux.

## Practice

- **Import PDF** saves the original in this browser’s IndexedDB. Keep the tab open during recognition. You can use the metronome or open a different piece while waiting. If a scan is interrupted, open the saved PDF and choose **Read notes**.
- The local server processes one PDF at a time, up to 50 MB and 15 minutes per attempt. It uses a temporary working directory and removes it after conversion. The library belongs to this browser profile and origin. Clearing site data removes it. Keep your original files.
- Clean, printed scores work best. Recognition can miss notes, rhythms, slurs and tempo marks. Compare **Original PDF** with **Follow notes**. Use **Attach MusicXML** in the original view to replace a transcription. Multiple recognized movements have a part selector.
- The player uses one steady quarter-note tempo. It looks for a MusicXML tempo or readable BPM marking on page one. If missing, the starting value is 80 BPM. Click the number to enter 20–300 BPM. Tempo edits are saved per piece.
- Click the staff or drag the timeline to seek. Use Space to play or pause and the arrow keys to change measures when the page has focus. **Metronome** works with or without playback.
- Choose **Loop**, then drag across the notes or tap the first and last notes. You can scroll between taps. Both notes are included. Drag either green edge to adjust the passage. Press **Play** if paused. Choose **Loop** again to turn it off, or select **Whole song** when choosing the passage to repeat the entire piece.
- Choose **Left**, **Both**, or **Right** above the score. For two-staff piano scores, Keyleaf assigns the upper staff to the right hand and the lower staff to the left. The other staff stays visible but dimmed. Playback, keyboard cues and MIDI practice follow the selected hand. Scores without a clear two-staff split use **All notes**.
- **Connect MIDI** requests Web MIDI input in a compatible browser on localhost or HTTPS. Play notes to see their names. **Keyboard** hides or shows the playable on-screen piano.
- Turn on **Wait for MIDI** and press **Play**. The cursor waits for the displayed pitch and octave. Hold the required notes of a chord together, in any order. Release and strike repeated notes again. The metronome can continue independently. A passage loop returns to its first chord when you finish it. Disconnecting the MIDI keyboard pauses practice.

## Checks

`npm test` runs unit tests. With the server running, `npm run smoke` checks Chrome playback, controls, cue alignment, simulated MIDI and MusicXML library persistence. To include local PDF recognition, run `TEST_PDF=/absolute/path/to/printed-score.pdf npm run smoke` with a short readable score. Set `APP_URL` to override the address.

## Credits

- [Salamander Grand Piano v3](https://github.com/sfzinstruments/SalamanderGrandPiano) by Alexander Holm, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The local MP3 samples are a subset of the [Tone.js distribution](https://github.com/Tonejs/audio/tree/master/salamander).
- [Verovio](https://www.verovio.org/) provides music engraving and note timing. [PDF.js](https://mozilla.github.io/pdf.js/) displays original pages. [Audiveris](https://github.com/Audiveris/audiveris) runs separately for optical music recognition with [Tesseract data](https://github.com/tesseract-ocr/tessdata).
- The opening study is a short practice arrangement of Beethoven’s Op. 27 No. 2 with a sustained ending. The landscape was generated for Keyleaf.
