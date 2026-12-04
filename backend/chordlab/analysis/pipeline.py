"""Analysis pipeline: independent, cached, re-runnable stages."""
from __future__ import annotations

import json
import logging
import numpy as np
import time
from pathlib import Path
from typing import Callable

from .. import config
from ..theory import harmony as harm
from ..theory import key as keymod
from . import audio, beats as beatmod, chords_btc, drums as drummod, lyrics, notes as notemod, refine, sections, stems, voice

log = logging.getLogger(__name__)

CORE = ["decode", "beats", "chords", "notes", "refine", "key", "sections", "harmony"]
EXTRA = ["stems", "refine_stems", "lyrics", "advanced_stems"]
ALL = CORE + EXTRA

Progress = Callable[[str, str, float], None]  # (stage, status, fraction)


class Song:
    def __init__(self, song_id: str):
        self.id = song_id
        self.dir = config.song_dir(song_id)
        self.adir = self.dir / "analysis"
        self.adir.mkdir(exist_ok=True)

    def path(self, name: str) -> Path:
        return self.adir / f"{name}.json"

    def has(self, name: str) -> bool:
        return self.path(name).exists()

    def load(self, name: str, default=None):
        p = self.path(name)
        if not p.exists():
            return default
        return json.loads(p.read_text())

    def save(self, name: str, data) -> None:
        tmp = self.path(name).with_suffix(".tmp")
        tmp.write_text(json.dumps(data, separators=(",", ":")))
        tmp.replace(self.path(name))

    @property
    def source(self) -> Path:
        return next(self.dir.glob("source.*"))


def _status(song: Song) -> dict:
    return song.load("status", {})


def _set_status(song: Song, stage: str, status: str, info: str | None = None, cb: Progress | None = None, frac: float = 0) -> None:
    st = _status(song)
    st[stage] = {"status": status, "at": time.time(), **({"info": info} if info else {})}
    song.save("status", st)
    if cb:
        cb(stage, status, frac)


def stage_decode(song: Song) -> None:
    info = audio.decode(song.source, song.dir)
    if info["duration"] > config.MAX_DURATION_S:
        raise ValueError(f"song longer than {config.MAX_DURATION_S // 60} minutes")
    video = audio.extract_video(song.source, song.dir / "video.mp4") if config.song_option(song.id, "video", config.KEEP_VIDEO) else False
    y, sr = audio.load_mono(Path(info["analysis"]))
    song.save("audio", {"video": video, "duration": round(info["duration"], 3), "tuning": round(audio.estimate_tuning(y, sr), 3),
                        "peaks": audio.waveform_peaks(y)})


def _mono(song: Song, name: str = "analysis.wav"):
    return audio.load_mono(song.dir / name)


def stage_beats(song: Song) -> None:
    y, sr = _mono(song)
    song.save("beats", beatmod.detect_beats(str(song.dir / "analysis.wav"), y, sr))


def stage_chords(song: Song) -> None:
    if not chords_btc.available():
        raise RuntimeError("chord model weights missing")
    y, sr = _mono(song)
    a = song.load("audio")
    probs, spf = chords_btc.frame_probabilities(y, sr, a.get("tuning", 0.0))
    try:
        np.save(song.dir / "probs_mix.npy", probs.astype(np.float32))
        (song.dir / "probs_spf.txt").write_text(str(spf))
    except Exception:  # noqa: BLE001
        pass
    b = song.load("beats", {})
    segs = chords_btc.decode_beats(probs, spf, b.get("beats", []), a["duration"]) if b.get("beats") \
        else chords_btc.decode_frames(probs, spf)
    song.save("chords_raw", segs)


def stage_notes(song: Song, source: str = "analysis.wav", name: str = "notes", **kw) -> None:
    res = notemod.transcribe(song.dir / source, **kw)
    res["midi"].write(str(song.dir / f"{name}.mid"))
    song.save(name, res["notes"])


def stage_refine(song: Song) -> None:
    raw = song.load("chords_raw")
    notes = song.load("notes_acc") or song.load("notes") or []
    bass = song.load("notes_bass")
    song.save("chords", refine.refine_all(raw, notes, bass))


def _redecode(song: Song, probs: np.ndarray, spf: float) -> None:
    """Decode chords again from (blended / key-weighted) probabilities and refine with the notes."""
    b = song.load("beats", {})
    a = song.load("audio") or {}
    if not b.get("beats") or not a.get("duration"):
        return
    song.save("chords_raw", chords_btc.decode_beats(probs, spf, b["beats"], a["duration"]))
    stage_refine(song)


def _probs(song: Song) -> tuple[np.ndarray | None, float]:
    for name in ("probs_blend.npy", "probs_mix.npy", "probs.npy"):
        f = song.dir / name
        if f.exists():
            try:
                spf_f = song.dir / "probs_spf.txt"
                spf = float(spf_f.read_text()) if spf_f.exists() else 2048 / 22050
                return np.load(f), spf
            except Exception:  # noqa: BLE001
                return None, 0.0
    return None, 0.0


def stage_key(song: Song) -> None:
    chords = song.load("chords") or song.load("chords_raw")
    b = song.load("beats", {})
    k = keymod.detect_key(chords)
    # accuracy: second pass that gently favours chords of the detected key (only when the key is clear)
    probs, spf = _probs(song)
    if probs is not None and k.get("confidence", 0) >= 0.5 and "root" in k:
        try:
            _redecode(song, chords_btc.key_prior(probs, k["root"], k["mode"]), spf)
            chords = song.load("chords") or chords
            k = keymod.detect_key(chords)
        except Exception:  # noqa: BLE001 - keep the first pass if anything goes wrong
            pass
    k["regions"] = keymod.local_keys(chords, b.get("downbeats", []))
    song.save("key", k)


def stage_sections(song: Song) -> None:
    y, sr = _mono(song)
    b = song.load("beats", {})
    a = song.load("audio")
    chords = song.load("chords") or song.load("chords_raw")
    bt = b.get("beats", [])
    cb = audio.beat_sync_chroma(y, sr, bt, a.get("tuning", 0.0))
    # beat_sync_chroma prepends a segment before the first beat; drop it so columns align with beats
    if cb.shape[1] == len(bt) + 1:
        cb = cb[:, 1:]
    rms = audio.rms_per_interval(y, sr, bt + [a["duration"]])
    song.save("sections", sections.detect_sections(bt, b.get("positions", []), cb, chords, rms, a["duration"]))


def stage_harmony(song: Song) -> None:
    chords = song.load("chords") or song.load("chords_raw")
    k = song.load("key")
    ana = harm.analyze_progression(chords, k, k.get("regions"))
    song.save("harmony", {"segments": ana, "loops": harm.common_progressions(ana)})


def stage_stems(song: Song) -> None:
    if not stems.available():
        raise RuntimeError("demucs not installed")
    produced = stems.separate(song.dir / "master.wav", song.dir / "stems")
    song.save("stems", {"model": config.DEMUCS_MODEL, "stems": sorted(produced)})


def stage_advanced_stems(song: Song) -> None:
    if not stems.available():
        raise RuntimeError("demucs not installed")
    res = stems.advanced(song.dir)
    for name, data in res.pop("notes", {}).items():
        song.save(f"notes_{name}", data)
    st = song.load("stems") or {"model": config.DEMUCS_MODEL, "stems": []}
    st["advanced"] = res["stems"]
    st["advanced_info"] = res["info"]
    song.save("stems", st)


def stage_refine_stems(song: Song) -> None:
    """Re-run note transcription on clean stems, then refine chords and downstream stages again."""
    st = song.load("stems")
    if not st:
        raise RuntimeError("stems not available")
    sd = song.dir / "stems"
    paths = {s: str(sd / f"{s}.mp3") for s in st["stems"]}
    acc = stems.accompaniment(paths, song.dir / "accompaniment.wav")
    if acc:
        stage_notes(song, "accompaniment.wav", "notes_acc")
        # accuracy: detect chords again on the music without vocals and blend with the full-mix pass
        try:
            import librosa
            mix, spf = _probs(song)
            ya, _ = librosa.load(str(acc), sr=22050, mono=True)
            pa, spf_a = chords_btc.frame_probabilities(ya, 22050, (song.load("audio") or {}).get("tuning", 0.0))
            if mix is not None and len(mix):
                n = min(len(mix), len(pa))
                blend = 0.35 * mix[:n] + 0.65 * pa[:n]
            else:
                blend, spf = pa, spf_a
            np.save(song.dir / "probs_blend.npy", blend.astype(np.float32))
            (song.dir / "probs_spf.txt").write_text(str(spf or spf_a))
            _redecode(song, blend, spf or spf_a)
        except Exception as e:  # noqa: BLE001
            log.warning("instrumental chord pass skipped: %s", e)
    if "bass" in paths:
        res = notemod.transcribe(paths["bass"], max_hz=400)
        song.save("notes_bass", res["notes"])
    if "vocals" in paths:
        song.save("notes_vocals", voice.melody(notemod.transcribe(paths["vocals"], min_hz=80, max_hz=1100)["notes"]))
    if "drums" in paths:
        song.save("notes_drums", drummod.transcribe(paths["drums"]))
    stage_refine(song)
    stage_key(song)
    stage_sections(song)
    stage_harmony(song)


def stage_lyrics(song: Song) -> None:
    if not lyrics.available():
        raise RuntimeError("faster-whisper not installed")
    vocals = song.dir / "stems" / "vocals.mp3"
    src = vocals if vocals.exists() else song.dir / "analysis.wav"
    res = lyrics.transcribe(str(src))
    song.save("lyrics_ai", res)
    if (song.load("locks") or {}).get("words") or (song.load("lyrics_meta") or {}).get("source", "ai") != "ai":
        return  # the user's confirmed / imported lyrics stay; the new transcription is kept for matching
    song.save("lyrics", res)


STAGES: dict[str, Callable[[Song], None]] = {
    "decode": stage_decode, "beats": stage_beats, "chords": stage_chords, "notes": stage_notes,
    "refine": stage_refine, "key": stage_key, "sections": stage_sections, "harmony": stage_harmony,
    "stems": stage_stems, "refine_stems": stage_refine_stems, "lyrics": stage_lyrics,
    "advanced_stems": stage_advanced_stems,
}
OPTIONAL = {"notes", "stems", "refine_stems", "lyrics", "advanced_stems"}


def run(song_id: str, stages: list[str] | None = None, progress: Progress | None = None) -> dict:
    song = Song(song_id)
    todo = stages or CORE
    results = {}
    for i, name in enumerate(todo):
        _set_status(song, name, "running", cb=progress, frac=i / len(todo))
        t = time.time()
        try:
            STAGES[name](song)
            _set_status(song, name, "done", f"{time.time() - t:.1f}s", progress, (i + 1) / len(todo))
            results[name] = "done"
        except Exception as e:  # noqa: BLE001
            log.exception("stage %s failed", name)
            status = "unavailable" if name in OPTIONAL else "error"
            _set_status(song, name, status, str(e)[:300], progress, (i + 1) / len(todo))
            results[name] = status
            if name not in OPTIONAL and name in ("decode", "chords"):
                break
    return results


def merged(song_id: str) -> dict:
    song = Song(song_id)
    edits = song.load("edits", {"versions": [], "current": None})
    chords = song.load("chords") or song.load("chords_raw") or []
    key, harmony = song.load("key"), song.load("harmony")
    if edits.get("current") is not None:
        v = edits["versions"][edits["current"]]
        chords, key, harmony = v["chords"], v.get("key", key), v.get("harmony", harmony)
    lyr = song.load("lyrics")
    if lyr and chords:
        lyr = {**lyr, "lines": lyrics.align_chords(lyr["lines"], chords)}
    st = song.load("stems")
    return {
        "id": song_id, "status": _status(song), "audio": song.load("audio"), "beats": song.load("beats"),
        "chords": chords, "chords_original": song.load("chords") or song.load("chords_raw"),
        "edit_version": edits.get("current"), "edit_versions": len(edits.get("versions", [])),
        "key": key, "sections": song.load("sections"), "harmony": harmony,
        "stems": st["stems"] if st else [], "lyrics": lyr,
        "stems_advanced": (st or {}).get("advanced", []),
        "stem_labels": stems.ADVANCED_LABELS,
        "video": (song.dir / "video.mp4").exists(),
        "has_notes": song.has("notes"),
        "lyrics_meta": song.load("lyrics_meta") or ({"source": "ai", "confirmed": False} if lyr else None),
        "locks": song.load("locks") or {"chords": False, "words": False},
        "flats": keymod.key_uses_flats(key["root"], key["mode"]) if key else False,
    }


def recompute_after_edit(song_id: str, chords: list[dict]) -> dict:
    """Key + harmony for an edited chord list (cheap, synchronous)."""
    song = Song(song_id)
    b = song.load("beats", {})
    k = keymod.detect_key(chords)
    k["regions"] = keymod.local_keys(chords, b.get("downbeats", []))
    ana = harm.analyze_progression(chords, k, k["regions"])
    return {"key": k, "harmony": {"segments": ana, "loops": harm.common_progressions(ana)}}
