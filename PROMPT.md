# Build prompt — ChordLab (fresh rebuild of ChordAI Studio)

## Role
Senior audio-ML + full-stack engineer. Build production-grade, self-hosted code. No stubs for in-scope features.

## Task
Build **ChordLab**: a self-hosted music-analysis and practice web app (PWA) that matches the best-in-class version of each feature below. Chord analysis is the top priority.

## Objective
One personal tool that replaces Chord ai, Chordify, Moises, Capo, Hooktheory and Klangio. It should give the most accurate chords possible, plus practice tools, on a CPU-only ARM server.

## Context
- Owner: an IT infrastructure manager (self-hosting, Docker). Personal use only, single user, not commercial.
- Host: Oracle Cloud Free Tier, ARM Ampere A1 (4 vCPU / 24 GB RAM). **No GPU.** Must also run on x86.
- Delivery: PWA first (desktop + Android browser). Android wrapper (Capacitor) is a later milestone.
- Rule: heavy ML runs on the server. **Real-time features run in the browser** (Web Audio / AudioWorklet).

## Stack (fixed)
| Layer | Choice | Reason |
|---|---|---|
| API | Python 3.11, FastAPI, Pydantic v2 | ML ecosystem |
| DB | SQLite (WAL) via SQLModel | Single user, zero ops |
| Jobs | Huey with a SQLite backend | No Redis service needed |
| Chords | BTC transformer, large vocabulary (170 classes, MIT, weights bundled in GitHub repo jayg996/BTC-ISMIR19) + note-level refinement | Best open model with bundled weights |
| Notes / MIDI | Spotify Basic Pitch (ONNX runtime) | Polyphonic transcription, CPU-friendly |
| Beats / downbeats | madmom DBN downbeat tracker, with librosa fallback | Bar-accurate grid |
| Stems | Demucs htdemucs (4 stems), htdemucs_6s (guitar + piano) optional | Best open separation |
| Lyrics | faster-whisper (int8, `small` by default), word timestamps | CPU-viable |
| Import | yt-dlp, FFmpeg, direct-link resolvers for Google Drive and Dropbox | |
| PDF | ReportLab | No system dependencies |
| Frontend | React 18 + TypeScript + Vite, Zustand, vite-plugin-pwa | |
| Browser DSP | Web Audio, AudioWorklet, SoundTouch (time-stretch / pitch), Web MIDI | Real-time |
| Deploy | Docker Compose: `api`, `worker`, `web` (Caddy serving the static build + reverse proxy). Multi-arch (arm64 / amd64). | |

## Scope IN (28 features)
**Chord analysis (priority)**
1. Basic chords (maj, min, 7, sus2, sus4, dim, aug), per beat.
2. Advanced chords: BTC qualities (maj7, min7, 6, minmaj7, dim7, hdim7) plus extensions (9/11/13, add9/11, altered b9/#9/#11/b13). Extensions are inferred from Basic Pitch note salience inside each chord segment.
3. Slash chords: bass note from the lowest sustained Basic Pitch note, or from the bass stem if available.
4. Voicing & fretboard position: match the transcribed notes of each segment to generated shapes; return the best-matching shape and its position.
5. Live microphone chord detection: browser-side chroma (FFT in an AudioWorklet) + template matching over the same chord vocabulary, with a smoothing window.
6. Skill-level simplification: advanced → intermediate (triads + 7ths) → beginner (maj/min, capo-friendly).
7. Chord editor: edit any chord, pick from top-N model candidates, "apply to all identical chords", split/merge segments, undo. Edits are versioned so the original analysis is kept.
8. Key detection: global + local key (Krumhansl on chroma, weighted by chords), one-step transpose to any of the 12 keys.
9. Beat, bar & BPM grid: downbeats, time signature (3/4, 4/4, 6/8), tempo curve.
10. Note-level tab / solo transcription (beta): Basic Pitch notes → playable fret assignment (dynamic programming, minimizing hand movement) → ASCII tab + MusicXML.
11. Harmonic analysis: Roman numerals relative to the key, functional labels (T/S/D), borrowed and secondary dominants, scale suggestions per segment.
12. Song sections: self-similarity on beat-synchronous chroma + chord sequences → segments labelled Intro/Verse/Chorus/Bridge/Outro (most repeated section = Chorus).

**Import & audio**
13. Import: file upload (mp3, wav, flac, m4a, ogg, mp4, mov), URL (YouTube, SoundCloud, any yt-dlp site), Google Drive / Dropbox share links. Spotify and Apple Music are out (DRM): show a clear message.
14. Stem separation: vocals, drums, bass, other (plus guitar and piano with the 6-stem model). Per-stem mute, solo and volume in the player.
15. Speed (25–200%, pitch preserved) and looping that snaps to bars, with section loop presets.
16. Transpose audio pitch ±12 semitones with displayed chords kept in sync.
17. Smart capo: score capo 0–9 for open-shape friendliness; suggest the best.
18. Smart metronome: clicks scheduled on detected beat times (follows tempo drift), accented downbeats, 1–2 bar count-in.

**Display & practice**
21. Lyrics with chords: Whisper word timestamps aligned to chords; language auto-detect.
22. Chord diagrams & shape library: generated for guitar, bass, ukulele, mandolin, banjo and piano; ranked by difficulty (fret span, barre, finger count, open strings).
23. Alternate tunings: Standard, Drop D, DADGAD, Open G, Open D, half-step down, plus custom per instrument.
24. Play-along view: scrolling beat grid, current/next chord diagrams, lyrics line, sections bar.
25. Tuner: monophonic (MPM pitch) + polyphonic strum check (per-string FFT peak vs target).
26. Chord trainer: one-minute chord-change drills with metronome, optional mic verification using the live detector, session history.

**Export & library**
28. MIDI: chords MIDI, full-audio MIDI (Basic Pitch); Web MIDI out (play chords on a connected device) and in (highlight input notes).
29. PDF chord sheets: bars per line, lyrics on/off, diagrams on/off, transposition/capo applied, simplification level.
30. Stem / mix export: MP3 and WAV of any stem or custom mix.
31. Library & setlists (single user): search, tags, setlists, ordering. "Sync" means the server is the source of truth; the PWA caches analysed songs in IndexedDB for offline viewing.
33. Platforms: installable PWA (desktop + Android), responsive layout, offline viewing of cached songs.

## Scope OUT (later phases; design so they can plug in)
19 AI backing tracks · 20 backing band for chord charts · 27 real-time playing feedback/scoring · 31 multi-user accounts and shared setlists · 32 DAW/VST plugin.

## Constraints
- Analysis pipeline is a set of independent stages (`decode → beats → chords → notes → refine → key → sections → harmony → stems → lyrics`). Each stage caches its JSON and reports progress. Stages are re-runnable. Optional stages (stems, lyrics) are queued after the core analysis so chords show up first.
- Every model is optional at runtime: if weights are missing, that stage reports `unavailable` and the rest still works.
- Model weights download at Docker build time into a volume; nothing downloads during a request.
- Auth: single-user token (env `CHORDLAB_TOKEN`), sent as a Bearer header.
- Chord symbols use one canonical internal format (`root:quality(/bass)`, mir_eval-compatible) and a display formatter (`Cmaj7/G`).
- No telemetry, no third-party CDNs at runtime.

## Edge cases & risks
- Songs > 15 min: reject with a message (configurable).
- Mono / low-quality YouTube audio, live recordings, tuning ≠ A440: estimate the tuning offset (librosa) and compensate before chord detection.
- No-chord regions (`N`) and percussion-only sections.
- CPU time: target < 2× song length for the core analysis on 4 ARM cores; stems + lyrics are background jobs.
- yt-dlp breakage: pin the version and expose an "update yt-dlp" admin action.

## Deliverables
1. Monorepo: `backend/`, `frontend/`, `docker-compose.yml`, `Caddyfile`, `.env.example`, `README.md` (deploy on Oracle ARM in under 10 commands).
2. Tests: pytest for chord-symbol maths, simplification, capo, shape generation, harmony, key, sections and the API; a smoke test running the full pipeline on a sample song.
3. `scripts/benchmark.py`: compares the analysis to reference `.lab` files with mir_eval (root, majmin, sevenths, MIREX), so accuracy is measured rather than claimed.
4. A ZIP of the repo.

## Evaluation rubric
| Criterion | Pass |
|---|---|
| Chord accuracy | mir_eval majmin ≥ 0.80 on the bundled example; benchmark script runs |
| Completeness | All 28 in-scope features reachable in the UI or API |
| Robustness | Missing model → the stage degrades, the app keeps working |
| Ops | `docker compose up -d` on arm64 works; data in volumes |
| Code | Typed, tested, no dead stubs for in-scope features |

## Process
Plan → build backend core (chord engine first) → tests → frontend → integrate → run the pipeline end to end on a real song → fix → package. Report what's verified vs unverified.
