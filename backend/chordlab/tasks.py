"""Background jobs (Huey, SQLite storage; run with `huey_consumer chordlab.tasks.huey`)."""
from __future__ import annotations

import logging
import os

from huey import SqliteHuey

from . import config, db, importers
from .analysis import pipeline

log = logging.getLogger(__name__)
huey = SqliteHuey("chordlab", filename=str(config.QUEUE_PATH), immediate=os.environ.get("CHORDLAB_IMMEDIATE") == "1")


def _progress(song_id: str, base: float, span: float):
    def cb(stage: str, status: str, frac: float) -> None:
        db.update_song(song_id, stage=stage, progress=round(base + span * frac, 3))
    return cb


def _sync_meta(song_id: str) -> None:
    song = pipeline.Song(song_id)
    a, k, b = song.load("audio") or {}, song.load("key") or {}, song.load("beats") or {}
    db.update_song(song_id, duration=a.get("duration", 0.0), key=k.get("name", ""), bpm=b.get("bpm", 0.0))


@huey.task()
def import_url(song_id: str, url: str) -> None:
    try:
        db.update_song(song_id, state="importing", stage="download")
        info = importers.fetch_url(url, config.song_dir(song_id))
        row = db.update_song(song_id, title=info["title"], artist=info["artist"])
        log.info("imported %s", row.title if row else song_id)
    except Exception as e:  # noqa: BLE001
        db.update_song(song_id, state="error", error=str(e)[:400])
        return
    analyze(song_id)


@huey.task()
def analyze_task(song_id: str, stages: list[str] | None = None) -> None:
    analyze(song_id, stages)


def analyze(song_id: str, stages: list[str] | None = None) -> None:
    db.update_song(song_id, state="analyzing", error="")
    res = pipeline.run(song_id, stages, _progress(song_id, 0.0, 1.0 if stages else 0.7))
    if res.get("decode") == "error" or res.get("chords") == "error":
        st = pipeline.Song(song_id).load("status", {})
        err = (st.get("decode") or st.get("chords") or {}).get("info", "analysis failed")
        db.update_song(song_id, state="error", error=err)
        return
    _sync_meta(song_id)
    extras = []
    if stages is None:
        split = config.song_option(song_id, "split", None)  # None = server default, "off" | "quick" | "full"
        if split in ("quick", "full") or (split is None and config.AUTO_STEMS):
            extras += ["stems", "refine_stems"]
        if config.song_option(song_id, "lyrics", config.AUTO_LYRICS):
            extras += ["lyrics"]
        if split == "full" or (split is None and config.AUTO_ADVANCED_STEMS):
            extras += ["advanced_stems"]
    db.update_song(song_id, state="ready", progress=0.7 if extras else 1.0, stage="core done")
    if extras:
        extras_task(song_id, extras)


@huey.task()
def voice_task(song_id: str, bpm: float, beats_per_bar: int, offset: float, chords_per_bar: int) -> None:
    from .analysis import voice
    from .theory import harmony as harm
    song = pipeline.Song(song_id)
    try:
        db.update_song(song_id, state="analyzing", stage="melody")
        pipeline.stage_decode(song)
        dur = song.load("audio")["duration"]
        res = pipeline.notemod.transcribe(song.dir / "analysis.wav", min_hz=80, max_hz=1100)
        mel = voice.melody(res["notes"])
        song.save("notes", res["notes"])
        song.save("notes_vocals", mel)
        k = voice.key_of(mel)
        beats, pos = voice.grid(bpm, beats_per_bar, offset, dur)
        song.save("beats", {"engine": "click", "beats": beats, "positions": pos, "downbeats": [b for b, p in zip(beats, pos) if p == 1],
                            "beats_per_bar": beats_per_bar, "time_signature": f"{beats_per_bar}/4", "bpm": bpm, "tempo_curve": []})
        chords = voice.harmonize(mel, k, beats, pos, chords_per_bar)
        song.save("chords_raw", chords)
        song.save("chords", chords)
        k["regions"] = []
        song.save("key", k)
        song.save("sections", [{"start": 0.0, "end": dur, "label": "Song", "name": "Song", "group": "A", "bars": len(beats) // beats_per_bar}])
        ana = harm.analyze_progression(chords, k)
        song.save("harmony", {"segments": ana, "loops": harm.common_progressions(ana)})
        st = {s: {"status": "done", "at": 0} for s in ("decode", "notes", "beats", "chords", "key", "sections", "harmony")}
        song.save("status", st)
        db.update_song(song_id, state="ready", progress=1.0, stage="done", duration=dur, key=k["name"], bpm=bpm)
        if config.AUTO_LYRICS:
            extras_task(song_id, ["lyrics"])
    except Exception as e:  # noqa: BLE001
        db.update_song(song_id, state="error", error=str(e)[:300])


@huey.task()
def extras_task(song_id: str, stages: list[str]) -> None:
    pipeline.run(song_id, stages, _progress(song_id, 0.7, 0.3))
    _sync_meta(song_id)
    db.update_song(song_id, progress=1.0, stage="all done")
