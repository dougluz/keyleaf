# Keyleaf · Offline MVP

A pianist opens Keyleaf once online, finishes offline setup, then returns in airplane mode. They can bring their own score, practice it, close the app and come back tomorrow. They can also take their files to another device without an account.

**Import means copying a file to this device.** MusicXML and MXL play offline. PDFs open as sheet music. To follow notes on a PDF, attach MusicXML, reuse a saved transcription or explicitly request recognition on a configured server. Reconnecting never uploads anything automatically.

## Board

Track current status in [GitHub Issues](https://github.com/dougluz/keyleaf/issues). Each issue’s **Blocked by** and **Blocking** relationships show which work can start next.

The first integration PR covers [M1](#m1), [M2](#m2) and [M3](#m3) together. For subsequent work, use one branch and one pull request per issue. Include `Closes #<issue number>` in the PR description and keep the issue open in **Review** until merge. After merge, check which dependent cards are ready.

| Card | Work | Needs | Unlocks |
| --- | --- | --- | --- |
| [M1](#m1) | [Save scores on the device without sending them anywhere #1](https://github.com/dougluz/keyleaf/issues/1) | — | [M4](#m4) |
| [M2](#m2) | [Install Keyleaf and reopen it without a connection #2](https://github.com/dougluz/keyleaf/issues/2) | — | [M6](#m6) |
| [M3](#m3) | [Protect existing libraries and preserve imported originals #3](https://github.com/dougluz/keyleaf/issues/3) | — | [M4](#m4), [M5](#m5) |
| [M4](#m4) | [Manage scores and choose when to recognize a PDF #4](https://github.com/dougluz/keyleaf/issues/4) | [M1](#m1), [M3](#m3) | [M6](#m6) |
| [M5](#m5) | [Download originals and restore the whole library offline #5](https://github.com/dougluz/keyleaf/issues/5) | [M3](#m3) | [M6](#m6) |
| [M6](#m6) | [Verify a full practice session in airplane mode #6](https://github.com/dougluz/keyleaf/issues/6) | [M2](#m2), [M4](#m4), [M5](#m5) | [M7](#m7) |
| [M7](#m7) | [Release the offline beta and observe first use #7](https://github.com/dougluz/keyleaf/issues/7) | [M6](#m6) | — |

## MVP cards

### M1

**Save scores on the device without sending them anywhere**

- [x] Keep file picker and drag-and-drop for PDF, MusicXML, XML and MXL. Save with a title and optional composer, without sign-in.
- [x] Remove the automatic scan after save in `src/main.jsx`. Importing, opening and reconnecting must send zero score data, including to `/api/read`.
- [x] Show a PDF immediately. Allow attaching MusicXML offline or reusing an identical local automatic transcription. Preserve manual corrections. MusicXML opens in the player.
- [x] Change the import dialog, home page and help text to explain where files live and when recognition needs a server.

### M2

**Install Keyleaf and reopen it without a connection**

- [x] Link the manifest and icons from both Vite entry points. Launch into `/practice/` and support `/`, `/practice/` and the import shortcut offline.
- [x] Cache the versioned production assets, including lazy PDF.js and its worker, Verovio/WASM, fonts, images and every piano sample. Exclude private scores and API requests from the app cache.
- [x] Show when offline setup is complete and allow retry after interruption. An incomplete update leaves the previous version usable and never clears IndexedDB.

### M3

**Protect existing libraries and preserve imported originals**

- [x] Version the IndexedDB records. Test migration with existing PDFs, multi-part transcriptions, attached corrections, tempo and last-opened piece. Keep existing IDs stable.
- [x] Keep original file bytes and names for new imports, including compressed MXL, alongside playable data. For older XML-only records offer the surviving MusicXML and explain what is available.
- [x] Handle full or unavailable storage without losing previous data or showing a false success. Request persistent storage where supported and keep working if declined. Explain that clearing site data can remove the library.

### M4

**Manage scores and choose when to recognize a PDF**

- [x] List, reopen, rename, edit composer and confirm removal of a piece offline. Restore the chosen piece and its tempo after restart.
- [x] Distinguish PDF-only and playable pieces. Keep original viewing and local MusicXML attachment available offline.
- [x] Offer **Read notes** only as an explicit action when recognition is configured. Explain where the PDF goes before sending it. Keep the original and last good result on cancellation, failed recognition or lost connection.
- [x] Save successful results locally so the next practice session works offline. A disabled service never blocks library use.

### M5

**Download originals and restore the whole library offline**

- [x] Download a single original, or the available MusicXML for legacy entries. Export a portable archive with a versioned manifest, originals, parts, corrections, titles, composers and practice settings.
- [x] Restore into a fresh profile offline and compare file bytes, metadata, tempo and playback. Skip the demo and prevent duplicate imports or silent overwrites.
- [x] Validate the archive before changing the library. Test corrupt, oversized, unsupported and interrupted restores, and leave the existing library intact on failure.

### M6

**Verify a full practice session in airplane mode**

- [x] Prepare two Chrome profiles on the production home page. Close Chrome, stop the loopback server and relaunch offline before opening any scores.
- [x] Import a PDF, attach MusicXML and import a separate MXL. Play *Four corners*, an original four-bar exercise shared by `scripts/smoke.mjs` and `scripts/offline.mjs`. Check cached piano samples, a right-hand loop, metronome clicks and simulated MIDI input.
- [x] Restart offline at 72 BPM, down from 108. Transfer the downloaded ZIP to the second profile. Compare files, metadata and settings after restore and after failed and successful updates. Check for uploads during reconnection.
- [x] Record desktop Chrome and emulated phone evidence with simulated MIDI.

| Chrome check | Evidence |
| --- | --- |
| [Desktop at 1280 × 800](images/airplane-desktop.png) | The loop repeated with decoded piano samples. Simulated MIDI held the cursor on a wrong note and advanced on E4. |
| [Emulated phone at 390 × 844](images/airplane-mobile.png) | Touch controls restored three scores offline. With Web MIDI unavailable, the player explained the limitation and still played the restored score. |

With Node 25.4.0 and Chrome 158 on Linux, all six test files passed (`npm test`). The production build and all four smoke runs passed (`smoke`, `smoke:library`, `smoke:backup` and `smoke:offline`). The browser issued no upload requests during offline practice or reconnection.

**Pending hardware checks**

- [ ] Practice on a physical phone or tablet in airplane mode.
- [ ] Listen to piano playback and metronome clicks through speakers.
- [ ] Verify wait mode with a physical MIDI keyboard.

### M7

**Release the offline beta and observe first use**

- [ ] Deploy to a stable HTTPS address after reviewing dependency notices, sample credits and file handling. Keep public recognition disabled unless separately prepared for public uploads.
- [ ] Show how to install, check offline readiness, import a personal score and back it up. Explain that a plain PDF needs a transcription for note playback.
- [ ] Invite a small group of pianists to try their own pieces. Record where they get stuck, whether they reach practice unaided and whether they return within a week. Collect feedback without collecting scores.

## Later ideas

These are candidates. None blocks the beta. Dependencies below describe what a candidate needs if selected. Prices, quotas and payment models remain open.

| Card | Idea | Needs | What to test or build |
| --- | --- | --- | --- |
| <a id="b1"></a>B1 | [Test willingness to pay #8](https://github.com/dougluz/keyleaf/issues/8) | [M7](#m7) | Ask returning players to choose a concrete offer. Compare a one-time local upgrade with recurring services or scan credits. Separate stated interest, actual purchases and referrals. Keep originals and backups free. |
| <a id="b2"></a>B2 | [Save passages and annotations #9](https://github.com/dougluz/keyleaf/issues/9) | [M3](#m3) | Reopen a named loop, hand choice and notes after a restart. Include them in backup and restore. |
| <a id="b3"></a>B3 | [Record practice history locally #10](https://github.com/dougluz/keyleaf/issues/10) | [M3](#m3) | Show practice time and tempo per piece, with pause time excluded. Include export and deletion controls. |
| <a id="b4"></a>B4 | [Review MIDI mistakes and adapt practice #11](https://github.com/dougluz/keyleaf/issues/11) | [B3](#b3) | Capture wrong notes and timing separately from wait mode. Show difficult measures and offer tempo progression after successful repetitions. |
| <a id="b5"></a>B5 | [Offer hosted PDF recognition #12](https://github.com/dougluz/keyleaf/issues/12) | [M1](#m1) | Isolate workers, bound concurrent jobs, define upload retention and deletion, support retries and report progress. Measure page cost and recognition quality before setting limits. |
| <a id="b6"></a>B6 | [Improve conversion and export #13](https://github.com/dougluz/keyleaf/issues/13) | [M3](#m3) | Let players correct recognized notes and export derived MusicXML or MIDI. Keep original downloads independent. |
| <a id="b7"></a>B7 | [Add camera capture and batch recognition #14](https://github.com/dougluz/keyleaf/issues/14) | [B5](#b5) | Preview, crop and select pages. Show any cost before upload and avoid charging for failed or reused pages. |
| <a id="b8"></a>B8 | [Offer optional private sync #15](https://github.com/dougluz/keyleaf/issues/15) | [M3](#m3), [M5](#m5) | Add opt-in accounts and private storage. Test conflicts, offline changes, sign-out and account deletion without removing local access. |
| <a id="b9"></a>B9 | [Implement the chosen paid offer #16](https://github.com/dougluz/keyleaf/issues/16) | [B1](#b1) | Validate purchase, restore and cancellation. Add service quotas only for a hosted offer. Keep existing scores usable after downgrade. |
| <a id="b10"></a>B10 | [Explore native MIDI on tablets and phones #17](https://github.com/dougluz/keyleaf/issues/17) | [M6](#m6) | Test real keyboards on target devices. Prototype a native MIDI bridge where browser support falls short and assess packaging for iOS and Android. |
| <a id="b11"></a>B11 | [Run automated checks on pull requests and main #18](https://github.com/dougluz/keyleaf/issues/18) | — | Run unit tests, the production build and Chrome smoke, library and offline checks in GitHub Actions. Use generated fixtures and keep real Audiveris checks separate. |
