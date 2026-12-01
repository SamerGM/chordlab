# ChordLab

A self-hosted music-analysis and practice app (PWA). Import a song and ChordLab gives you beat-synced chords with extensions, slash chords and voicings, plus key, sections, harmony, stems, lyrics and tabs. It also has the practice tools: speed, pitch, loops, metronome, live mic chords, a tuner and a chord trainer.

Single user · CPU only · runs on Oracle Cloud Free Tier (ARM, 4 vCPU / 24 GB).

---

## Deploy (Oracle Cloud ARM / any Linux host with Docker)

```bash
sudo apt-get update && sudo apt-get install -y docker.io docker-compose-v2 unzip   # Ubuntu 22.04/24.04
unzip chordlab.zip && cd chordlab
cp .env.example .env && nano .env            # set CHORDLAB_TOKEN (and CHORDLAB_DOMAIN for HTTPS)
sudo docker compose build                    # ~15–25 min first time (downloads model weights)
sudo docker compose up -d
sudo docker compose logs -f worker           # watch the first analysis
```

Then open `https://<your-domain>` (or `http://<ip>`), go to **Settings → Access token**, and paste your `CHORDLAB_TOKEN`.

- **HTTPS is required** for the microphone (live chords, tuner, trainer) and for installing the PWA on a phone. Point a free DuckDNS name at the server's IP, set `CHORDLAB_DOMAIN=yourname.duckdns.org`, and open ports 80/443 in the Oracle VCN security list *and* in the instance's iptables. Caddy gets the certificate automatically.
- **Install as an app:** in Chrome on Android or desktop, open the menu and choose *Install app*. Analysed songs stay viewable offline.
- **Updating yt-dlp** when YouTube breaks: Settings → *Update YouTube downloader*, or rebuild.
- **Bigger models:** `docker compose build --build-arg DEMUCS_MODEL=htdemucs_6s --build-arg WHISPER_MODEL=medium`, then set the same names in `.env`.

## Android app (APK)

GitHub Actions builds a signed APK on every push to `main` (`.github/workflows/android.yml`) and publishes it as a release. On your phone, open the repo's **Releases** page, download `ChordLab-N.apk`, and allow "install unknown apps" for your browser.

In the app, open **Settings** and enter your server address and token. Chord sheets, the tuner, the trainer and live chords work with no server at all. Local build: `cd frontend && npm run build:android && cd android && ./gradlew assembleRelease`.

## Languages

- **Interface:** English or Arabic (Settings → Interface language, or the ع / EN button in the top bar). Arabic switches the whole layout to right-to-left. The first launch follows the phone's language.
- **Lyrics:** Arabic, English or mixed in one sheet. Each line gets its own direction automatically.
- **Chord names:** C D E (letters), Do Re Mi (Latin solfège) or دو ري مي (Arabic solfège, minor written as "ري م"). Typed or pasted chords are understood in any of the three forms (`Sol7`, `لام`, `ري مينور`, `Am`).

## Chord sheets

Lyrics with chord chips over the words, laid out automatically right-to-left for Arabic, with section labels.
- **Create:** type ChordPro (`[C]word`), paste or open a text file (.txt/.chopro/.cho/.crd/.pro, UTF-8 or Arabic Windows-1256) with plain lyrics or "chords line above lyrics" text, or open an analysed song and tap **📄 Chord sheet**.
- **Your lyrics + the song's chords:** on a song, tap **📝 My lyrics + chords** (or choose a song in Import). Paste or open your own lyrics. The app aligns your words to the sung words it transcribed, ignoring Arabic diacritics and spelling variants, then puts each detected chord on the word where it lands. Your words, line breaks and section labels ([Chorus], [العدد]) stay exactly as typed. Intro, solo and outro chords go on their own lines. Without a transcription, chords are spread across the lines, and the sheet is marked "estimated" so you know to check it.
- **Edit:** tap any word to set its chord. The chord picker suggests the song's chords and the key's diatonic chords.
- **Transpose:** − / key / + buttons. **Save key** rewrites the whole sheet in the new key.
- **Levels:** Simple / Medium / Hard (Hard = as written; Simple = major/minor triads + dominant 7ths).
- **Export:** PDF (A4), PNG, ChordPro text, in dark or light theme. On Android, Share opens the system share sheet (WhatsApp, Drive, print).
- **Storage:** sheets are saved on the device first and synced to the server when online.

## Features (28 in scope)

| # | Feature | How it's done |
|---|---|---|
| 1–2 | Basic + advanced chords | BTC transformer, 170-class vocabulary (maj/min/7/maj7/m7/6/dim7/m7b5/sus…), decoded per beat with a Viterbi pass that suppresses flicker. 9/11/13 and altered tensions are added from Basic Pitch note analysis. |
| 3 | Slash chords | The lowest sustained note per chord (from the bass stem once stems exist) |
| 4 | Voicing & position | Transcribed notes matched against generated fretboard shapes; shown as "as played" in Play view |
| 5 | Live mic chords | In the browser: FFT → chroma → templates, with a stability filter |
| 6 | Skill levels | Advanced / Intermediate / Beginner simplification, applied everywhere including PDFs |
| 7 | Chord editor | Click any beat: top model candidates, free-text entry, *apply to all identical*, split, merge, undo. Saves numbered versions; the original analysis is never overwritten. |
| 8 | Key | Global key + modulations (≥16 bars), confidence, alternatives; transpose ±12 |
| 9 | Beats / bars / BPM | madmom downbeat tracker, meter, tempo curve; loops snap to bars |
| 10 | Note-level tab (beta) | Basic Pitch notes → fingering optimised for hand position → ASCII tab, MusicXML, MIDI. Set a loop to tab one solo. |
| 11 | Harmony | Roman numerals, T/S/D function, secondary dominants, borrowed chords, scale to improvise over each chord, repeated progressions |
| 12 | Sections | Self-similarity on chroma + chords → Intro/Verse/Pre-Chorus/Chorus/Bridge/Outro; click a section to loop it |
| 13 | Import | Upload (audio + video), YouTube/SoundCloud/any yt-dlp site, Google Drive & Dropbox share links. Spotify/Apple Music are refused (DRM), with an explanation. |
| 14 | Stems | Demucs htdemucs (4 stems) or htdemucs_6s (6 stems); per-stem volume/mute/solo |
| 14+ | **Advanced stems** (on demand, or automatic with `CHORDLAB_AUTO_ADVANCED_STEMS=1`) | 8 stems: **lead vocals / backing vocals** (UVR karaoke model run on the vocal stem), **lead guitar / rhythm guitar** (pitch-guided harmonic masking of the 6-stem guitar), piano, bass, drums, other. Switch Basic ⇄ Advanced in the mixer. The guitar split is DSP, not a trained model: best on single-note lines over chords; parts playing the same pitch stay in "rhythm". |
| 13+ | **Video in sync with chords** | Imports keep a silent ≤480p copy of the video (YouTube and any yt-dlp site, plus uploaded mp4/mov). It plays locked to the ChordLab player (seek, loop, speed, pause), so stems/pitch/speed still apply, with the current and next chord and the lyric line overlaid. Songs imported earlier fall back to a muted YouTube embed. |
| 15 | Speed & loop | 25–200% with pitch preserved (SoundTouch in the browser); bar-snapped A–B loops |
| 16 | Transpose | Audio pitch and chord names move together (audio can be unlinked) |
| 17 | Smart capo | Scores capo 0–9 by how easy the shapes are; shows the "play as" shapes |
| 18 | Smart metronome | Clicks on the detected beats (follows tempo drift), accented downbeats, 1–2 bar count-in |
| 21 | Lyrics + chords | faster-whisper word timestamps (on the vocal stem), chords placed over words |
| 22 | Diagrams & shape library | Generated for guitar, bass, ukulele, mandolin, banjo, piano; ranked by difficulty; click to cycle voicings; left-handed option |
| 23 | Alternate tunings | Drop D, DADGAD, Open G/D/E, half-step down, Drop C, ukulele/banjo/bass tunings, or any custom tuning |
| 24 | Play-along view | Big current/next chord + diagrams, beat dots, scrolling bar strip, karaoke lyrics |
| 25 | Tuner | Single string (MPM pitch detection) + polyphonic strum check (all strings at once); adjustable A4 |
| 26 | Chord trainer | One-minute changes with click; count by tap/Space or verify with the mic; personal bests; pick the hardest change from a song |
| 28 | MIDI | Chord MIDI, full-audio note MIDI; Web MIDI out (song chords play on your keyboard/synth) and in (identifies the chord you hold) |
| 29 | PDF | Chords-over-lyrics + bar chart, diagrams, sections; transpose/capo/level/bars-per-line applied |
| 30 | Stem / mix export | MP3/WAV of any stem, the instrumental, or your current mix with pitch/speed (Rubber Band, server-side) |
| 31 | Library & setlists | Search, tags, favourites, setlists with order, notes and per-song transpose/capo |
| 33 | Platforms | Installable PWA (desktop + Android), responsive, offline viewing of analysed songs |

**Deferred (later phases):** 19 AI backing tracks · 20 backing band for chord charts · 27 real-time playing feedback/scoring · 31 multi-user accounts & shared setlists · 32 DAW/VST plugin. The pipeline is stage-based (`chordlab/analysis/pipeline.py`), so these can be added as new stages.


## No server needed: phone and desktop

| | Phone app (Android APK) | ChordLab Desktop (Windows / Mac) |
|---|---|---|
| Where it runs | Entirely on the phone (offline) | Entirely on your computer |
| Chords, beats, key, sections, notes, sheet music, tabs, exports | ✅ same models as the server (chords agree 99 % frame-by-frame) | ✅ |
| Lyrics (Whisper small, word timing, Arabic + English) | ✅ ~1–3 min per song | ✅ faster |
| YouTube / SoundCloud / Bandcamp / direct links | ✅ downloaded on the phone (NewPipe Extractor) | ✅ yt-dlp |
| Stem separation (vocals/drums/bass/…, lead/rhythm guitar, backing vocals) | via Desktop over Wi-Fi | ✅ |
| Size | ~380 MB APK (all models inside) | ~1 GB installer (all models inside) |

**How the phone engine works:** the unchanged FastAPI backend and analysis pipeline run inside the app through
[Pyodide](https://pyodide.org) (Python compiled to WebAssembly) in a background worker; the chord transformer and
Basic Pitch run as ONNX models (onnxruntime-web), Whisper through transformers.js, and the few native pieces
(ffmpeg decoding, librosa CQT, madmom beats) are replaced by Web Audio decoding and numpy code in
`backend/chordlab/mobile/`. Songs are stored in the app's private storage.

**Phone + laptop:** in ChordLab Desktop tick *Let my phone connect*, then in the phone's Settings choose
*ChordLab Desktop / server on my network* and enter the address and access token it shows.

Builds: `.github/workflows/android.yml` (APK, assets assembled by `scripts/build_engine_assets.py`) and
`.github/workflows/desktop.yml` (PyInstaller app + Inno Setup installer / DMG).

## Sheet music, touch instruments and singing

| Where | What you get |
|---|---|
| Song → **Sheet music** | **Lead sheet** (melody + chord symbols + words), **Instrument part** (piano grand staff, acoustic/electric guitar notes + tab, bass, drum kit), **Chord chart** (slash notation), **Full score** (vocals, piano, guitar, bass, drums), **Chord diagrams** (guitar poster with finger numbers, piano keyboards with root/1st/2nd inversion, ukulele, bass, mandolin), **Key chart** (I–vii° / Nashville table, chords used in the song highlighted). Parts are *Arranged* (written from the chords at Simple/Medium/Hard) or *As recorded* (transcribed from the stems). Play the sheet with a moving cursor, print / save as PDF, export MIDI or Guitar Pro (.gp → MuseScore, TuxGuitar, Guitar Pro). |
| **Instruments** | GarageBand-style touch instruments: multi-touch piano (5 sounds, octave shift, computer keys), acoustic & electric guitar (chord strip from a key or from any analysed song, swipe-strum strings, power chords, palm mute, 4 amp tones), bass fretboard with chord tones highlighted, 12 velocity-sensitive drum pads with Rock / Pop / Maqsoum / Ballad grooves. |
| **Sing → Live** | Note + cents, pitch trace, key and scale from your voice, the chord that fits what you are singing right now, progression history, optional chord accompaniment, and simultaneous chord detection from an instrument. |
| **Sing → Record a melody** | Sing over a click (count-in bar); the server transcribes it, finds key/scale, harmonises it and opens it as a song with a printable lead sheet. |

## Accuracy: measured, not claimed

```bash
python scripts/benchmark.py song.mp3 song.lab              # or --dir folder/ with name.mp3 + name.lab pairs
```

This reports mir_eval MIREX metrics (root, majmin, sevenths, tetrads…) at three levels: raw BTC frames, beat-Viterbi, and the full ChordLab pipeline. Run it on 5–10 songs you know well. Hand-checked `.lab` files are the only honest way to compare against Chord ai.

The BTC model is published at about 0.80–0.83 majmin on standard datasets. Refinement adds extensions and bass notes on top of that.

## Architecture

```
web (Caddy: PWA static + HTTPS + /api proxy)
 └─ api (FastAPI, SQLite WAL)  ── queue (Huey on SQLite) ──  worker (1 process)
      data volume: songs/<id>/{source.*, master.wav, play.mp3, stems/*.mp3, analysis/*.json}
```

Pipeline: `decode → beats → chords → notes → refine → key → sections → harmony` (the core; chords appear after about 1× song length), then `stems → refine_stems → lyrics` in the background. Each stage writes its own JSON and can be re-run on its own (`POST /api/songs/{id}/rerun`). If a model is missing, its stage reports `unavailable` and the rest of the app keeps working.

Real-time features (playback DSP, metronome, live chords, tuner, trainer, MIDI) run in the browser. Everything heavy runs on the server.

## Development

```bash
# backend
python3.11 -m venv .venv && . .venv/bin/activate
pip install --extra-index-url https://download.pytorch.org/whl/cpu -r backend/requirements.txt
pip install --no-deps basic-pitch==0.4.0 && pip install cython && pip install --no-build-isolation "madmom @ git+https://github.com/CPJKU/madmom"
cd backend && CHORDLAB_IMMEDIATE=1 uvicorn chordlab.api:app --reload    # IMMEDIATE runs jobs inline, no worker needed
python -m pytest -q
# frontend
cd frontend && npm install && npm run dev                                  # proxies /api to :8000
```

## Credits

BTC chord model © Jonggwon Park et al., MIT licence (vendored in `backend/chordlab/analysis/btc`). It also uses Basic Pitch (Spotify, Apache-2.0), Demucs (Meta, MIT), faster-whisper (MIT), madmom (BSD; its bundled models are CC BY-NC-SA, so personal use only), SoundTouch JS (LGPL) and yt-dlp (Unlicense).
