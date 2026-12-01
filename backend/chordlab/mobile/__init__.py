"""On-device engine (phone app).

The unchanged ChordLab backend (FastAPI app, pipeline, theory, exports) runs inside Pyodide in a Web Worker.
Things that need native libraries are swapped here:

* decoding happens in the WebView (Web Audio) -> 22.05 kHz mono PCM is handed in as ``pcm.npy``
* CQT, tuning, beats and chroma come from :mod:`.dsp` (numpy only)
* the chord transformer and Basic Pitch run in onnxruntime-web; their outputs are cached here before the
  pipeline runs (``probs.npy`` / ``bp.npz``)
* lyrics come from Whisper (transformers.js) as ``lyrics_js.json``
* threads don't exist -> anyio's thread pool runs callables inline
"""
from __future__ import annotations

import json
import os
from pathlib import Path

import numpy as np

os.environ.setdefault("CHORDLAB_AUTO_STEMS", "0")
os.environ.setdefault("CHORDLAB_AUTO_ADVANCED_STEMS", "0")
os.environ.setdefault("CHORDLAB_KEEP_VIDEO", "0")
os.environ.setdefault("CHORDLAB_IMMEDIATE", "1")
os.environ.setdefault("CHORDLAB_AUTO_LYRICS", "0")   # the worker runs Whisper itself after the core analysis

import anyio.to_thread  # noqa: E402


async def _run_sync_inline(func, *args, **kwargs):  # noqa: ANN001
    kwargs.pop("abandon_on_cancel", None)
    kwargs.pop("cancellable", None)
    kwargs.pop("limiter", None)
    return func(*args)

anyio.to_thread.run_sync = _run_sync_inline  # type: ignore[assignment]

from .. import config, db, tasks  # noqa: E402
from ..analysis import audio, beats as beatmod, chords_btc, lyrics, notes as notemod, pipeline, stems  # noqa: E402
from . import dsp  # noqa: E402

BTC_MEAN = BTC_STD = None


def _sdir(path) -> Path:
    p = Path(path)
    return p if p.is_dir() else p.parent


def _pcm(song_dir: Path) -> np.ndarray:
    return np.load(song_dir / "pcm.npy")


# ------------------------------------------------------------------ patched audio layer
def _decode(src: Path, dst_dir: Path) -> dict:
    y = _pcm(dst_dir)
    play = dst_dir / "play.mp3"
    if not play.exists():
        os.symlink(Path(src).name, play)   # the player decodes any format; no transcoding on the phone
    return {"master": str(dst_dir / "play.mp3"), "analysis": str(dst_dir / "analysis.wav"),
            "play": str(dst_dir / "play.mp3"), "duration": len(y) / dsp.SR}


def _load_mono(path, sr: int = 22050):
    return _pcm(_sdir(path)), dsp.SR


def _beat_sync_chroma(y, sr, beats, tuning=0.0):
    # the pipeline passes PCM, not a path: the current song's chroma was cached by prepare()
    ch = np.load(_CURRENT["dir"] / "chroma.npy")
    return dsp.beat_sync(ch, beats)


def _beats_numpy(y, sr):
    times, bass = dsp.track_beats(y)
    ph = dsp.downbeat_phase(times, bass, 4)
    return times, [((i - ph) % 4) + 1 for i in range(len(times))]


def _madmom_unavailable(path):
    raise RuntimeError("madmom is not available on the phone")


def _frame_probabilities(y, sr, tuning=0.0):
    p = np.load(_CURRENT["dir"] / "probs.npy")
    return p, dsp.CQT_HOP / dsp.SR


def _transcribe(path, onset_threshold=0.5, frame_threshold=0.3, min_note_ms=80, min_hz=None, max_hz=None):
    from . import bp_notes
    d = _sdir(path)
    z = np.load(d / "bp.npz")
    out = {"note": z["note"], "onset": z["onset"], "contour": z["contour"]}
    min_len = int(np.round(min_note_ms / 1000 * (22050 / 256)))
    midi, events = bp_notes.model_output_to_notes(out, onset_thresh=onset_threshold, frame_thresh=frame_threshold,
                                                  min_note_len=min_len, min_freq=min_hz, max_freq=max_hz,
                                                  multiple_pitch_bends=False, melodia_trick=True, midi_tempo=120)
    notes = [{"start": round(float(s), 4), "end": round(float(e), 4), "pitch": int(p), "velocity": round(float(a), 3)}
             for s, e, p, a, *_ in events]
    notes.sort(key=lambda n: (n["start"], n["pitch"]))
    return {"notes": notes, "midi": midi}


def _lyrics_transcribe(path, language=None):
    p = _sdir(path) / "lyrics_js.json"
    if not p.exists():
        raise RuntimeError("lyrics not transcribed yet")
    return json.loads(p.read_text())


_CURRENT: dict = {"dir": None}

audio.decode = _decode
audio.load_mono = _load_mono
audio.estimate_tuning = lambda y, sr: dsp.estimate_tuning(y)
audio.beat_sync_chroma = _beat_sync_chroma
audio.extract_video = lambda *a, **k: False
beatmod._madmom = _madmom_unavailable
beatmod._librosa = _beats_numpy
chords_btc.available = lambda: True
chords_btc.frame_probabilities = _frame_probabilities
notemod.available = lambda: True
notemod.transcribe = _transcribe
lyrics.available = lambda: (_CURRENT["dir"] is not None and (_CURRENT["dir"] / "lyrics_js.json").exists())
lyrics.transcribe = _lyrics_transcribe
stems.available = lambda: False

_orig_stage_chords = pipeline.stage_chords


def _stage_chords_rephase(song) -> None:
    """Chords mostly change on downbeats: re-pick meter (3 or 4) and downbeat phase from the decoded chords."""
    _orig_stage_chords(song)
    b = song.load("beats") or {}
    bt = b.get("beats") or []
    segs = song.load("chords_raw") or []
    if len(bt) < 8 or len(segs) < 4:
        return
    starts = np.array([s["start"] for s in segs[1:] if s["label"] != "N"])
    idx = [int(np.argmin(np.abs(np.array(bt) - t))) for t in starts if np.min(np.abs(np.array(bt) - t)) < 0.15]
    if len(idx) < 4:
        return
    best = None
    for bpb in (4, 3):
        for ph in range(bpb):
            frac = np.mean([(i - ph) % bpb == 0 for i in idx])
            score = frac + (0.08 if bpb == 4 else 0.0)
            if best is None or score > best[0]:
                best = (score, bpb, ph)
    _, bpb, ph = best
    pos = [((i - ph) % bpb) + 1 for i in range(len(bt))]
    ibi = np.diff(bt)
    bpm = float(60.0 / np.median(ibi))
    b.update({"positions": pos, "downbeats": [t for t, p in zip(bt, pos) if p == 1], "beats_per_bar": bpb,
              "time_signature": "6/8" if bpb == 3 and bpm > 140 else f"{bpb}/4"})
    song.save("beats", b)


pipeline.stage_chords = _stage_chords_rephase
pipeline.STAGES["chords"] = _stage_chords_rephase


# ------------------------------------------------------------------ calls from the worker
def init(btc_mean: float, btc_std: float) -> None:
    global BTC_MEAN, BTC_STD
    BTC_MEAN, BTC_STD = btc_mean, btc_std
    config.SONGS_DIR.mkdir(parents=True, exist_ok=True)
    db.init()


def create_song(title: str, artist: str, source_type: str, source_ref: str) -> str:
    row = db.SongRow(title=title or "Untitled", artist=artist or "", source_type=source_type, source_ref=source_ref)
    with db.session() as s:
        s.add(row)
        s.commit()
        s.refresh(row)
    config.song_dir(row.id)
    db.update_song(row.id, state="analyzing", stage="reading audio", progress=0.02)
    return row.id


def set_progress(song_id: str, stage: str, progress: float) -> None:
    db.update_song(song_id, state="analyzing", stage=stage, progress=round(progress, 3))


def set_error(song_id: str, msg: str) -> None:
    db.update_song(song_id, state="error", error=msg[:400])


def save_pcm(song_id: str, pcm) -> float:
    """pcm: 22.05 kHz mono float32 (JS Float32Array). Returns duration."""
    d = config.song_dir(song_id)
    y = np.asarray(pcm.to_py() if hasattr(pcm, "to_py") else pcm, dtype=np.float32)
    np.save(d / "pcm.npy", y)
    return len(y) / dsp.SR


def prepare(song_id: str):
    """Tuning + CQT. Returns (normalised BTC features as float32 bytes, n_frames) and caches the chroma."""
    d = config.song_dir(song_id)
    y = _pcm(d)
    dev = dsp.estimate_tuning(y)
    (d / "tuning.json").write_text(json.dumps({"semitones": dev}))
    tuning_bins = dev * dsp.BPO / 12
    chunk = int(dsp.SR * 10)
    mags = []
    for s in range(0, len(y), chunk):
        seg = y[s:s + chunk]
        if len(seg) < dsp.CQT_HOP:
            break
        mags.append(dsp.cqt(seg, tuning_bins))
    C = np.concatenate(mags, axis=1)
    np.save(d / "chroma.npy", dsp.chroma_from_cqt(C))
    f = ((np.log(C + 1e-6).T - BTC_MEAN) / BTC_STD).astype(np.float32)
    return f.tobytes(), f.shape[0]


def save_probs(song_id: str, buf, n_frames: int) -> None:
    d = config.song_dir(song_id)
    p = np.frombuffer(bytes(buf.to_py() if hasattr(buf, "to_py") else buf), dtype=np.float32).reshape(-1, 170)[:n_frames]
    np.save(d / "probs.npy", p)


def bp_windows(song_id: str):
    """Basic Pitch input windows (n, 43844) float32 bytes, exactly as basic_pitch.inference builds them."""
    y = _pcm(config.song_dir(song_id))
    n_samples, overlap = 43844, 30 * 256
    hop = n_samples - overlap
    y = np.concatenate([np.zeros(overlap // 2, np.float32), y])
    wins = []
    for i in range(0, len(y), hop):
        w = y[i:i + n_samples]
        if len(w) < n_samples:
            w = np.pad(w, (0, n_samples - len(w)))
        wins.append(w)
    return np.stack(wins).astype(np.float32).tobytes(), len(wins)


def save_bp(song_id: str, note, onset, contour, n_windows: int) -> None:
    d = config.song_dir(song_id)
    y_len = len(_pcm(d))

    def unwrap(buf, bins):
        a = np.frombuffer(bytes(buf.to_py() if hasattr(buf, "to_py") else buf), dtype=np.float32).reshape(n_windows, 172, bins)
        a = a[:, 15:-15, :]
        a = a.reshape(-1, bins)
        return a[: int(np.floor(y_len * (86 / 22050)))]
    np.savez(d / "bp.npz", note=unwrap(note, 88), onset=unwrap(onset, 88), contour=unwrap(contour, 264))


def analyze(song_id: str) -> str:
    _CURRENT["dir"] = config.song_dir(song_id)
    try:
        tasks.analyze(song_id)
        a = pipeline.Song(song_id).load("audio") or {}
        tj = _CURRENT["dir"] / "tuning.json"
        if tj.exists() and a:
            a["tuning"] = json.loads(tj.read_text())["semitones"]
            pipeline.Song(song_id).save("audio", a)
    finally:
        _CURRENT["dir"] = None
    with db.session() as s:
        row = s.get(db.SongRow, song_id)
    return row.state if row else "missing"


def voice(song_id: str, bpm: float, beats_per_bar: int, offset: float, chords_per_bar: int) -> None:
    _CURRENT["dir"] = config.song_dir(song_id)
    try:
        tasks.voice_task(song_id, bpm, beats_per_bar, offset, chords_per_bar)
    finally:
        _CURRENT["dir"] = None


def save_lyrics(song_id: str, data: str) -> None:
    d = config.song_dir(song_id)
    (d / "lyrics_js.json").write_text(data)
    _CURRENT["dir"] = d
    try:
        pipeline.run(song_id, ["lyrics"])
    finally:
        _CURRENT["dir"] = None


# ------------------------------------------------------------------ ASGI bridge
async def request(method: str, path: str, query: str, headers, body) -> tuple:
    """Run one HTTP request through the FastAPI app; returns (status, headers dict, body bytes)."""
    from ..api import app
    hdrs = [(k.lower().encode(), str(v).encode()) for k, v in (headers.to_py() if hasattr(headers, "to_py") else headers).items()]
    raw = bytes(body.to_py()) if body is not None and hasattr(body, "to_py") else (body or b"")
    scope = {"type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": method.upper(),
             "scheme": "http", "path": path, "raw_path": path.encode(), "query_string": query.encode(),
             "root_path": "", "headers": hdrs, "client": ("127.0.0.1", 0), "server": ("local", 80)}
    sent = False

    async def receive():
        nonlocal sent
        if not sent:
            sent = True
            return {"type": "http.request", "body": raw, "more_body": False}
        return {"type": "http.disconnect"}

    status, out_headers, chunks = 500, {}, []

    async def send(msg):
        nonlocal status, out_headers
        if msg["type"] == "http.response.start":
            status = msg["status"]
            out_headers = {k.decode(): v.decode() for k, v in msg.get("headers", [])}
        elif msg["type"] == "http.response.body":
            chunks.append(msg.get("body", b""))

    await app(scope, receive, send)
    return status, out_headers, b"".join(chunks)
