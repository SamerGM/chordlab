"""ChordLab HTTP API."""
from __future__ import annotations

import json
import os
import shutil
import time
from pathlib import Path
from typing import Optional

from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import config, db, exports, importers, tasks
from .analysis import chords_btc, lyrics, notes as notemod, pipeline, stems
from .theory import chords as chordmod
from .theory.capo import suggest_capo
from .theory.shapes import list_tunings, shapes_for
from .theory.simplify import LEVELS, simplify_segments

app = FastAPI(title="ChordLab", version="1.1.0")
# The Android app runs on its own origin (https://localhost) and calls this server cross-origin.
# Auth is a bearer token (no cookies), so a permissive CORS policy does not expose anything.
app.add_middleware(CORSMiddleware, allow_origins=os.environ.get("CHORDLAB_CORS", "*").split(","),
                   allow_methods=["*"], allow_headers=["*"], expose_headers=["Content-Disposition"])
db.init()


# ------------------------------------------------------------------ auth
def auth(request: Request) -> None:
    if not config.TOKEN:
        return
    tok = request.headers.get("authorization", "").removeprefix("Bearer ").strip() or request.query_params.get("token", "")
    if tok != config.TOKEN:
        raise HTTPException(401, "invalid token")


@app.exception_handler(importers.ImportErrorUser)
async def _user_err(_, exc: importers.ImportErrorUser):
    return JSONResponse({"detail": str(exc)}, status_code=400)


# ------------------------------------------------------------------ meta
@app.get("/api/health")
def health():
    return {"ok": True, "version": app.version, "auth": bool(config.TOKEN), "models": {
        "chords": chords_btc.available(), "notes": notemod.available(), "stems": stems.available(),
        "lyrics": lyrics.available(), "advanced_stems": stems.available() and stems.karaoke_available(),
        "demucs_model": config.DEMUCS_MODEL, "whisper_model": config.WHISPER_MODEL},
        "limits": {"max_duration_s": config.MAX_DURATION_S, "max_upload_mb": config.MAX_UPLOAD_MB}}


@app.get("/api/tunings", dependencies=[Depends(auth)])
def tunings():
    return list_tunings()


@app.get("/api/shapes", dependencies=[Depends(auth)])
def shapes(chord: str, instrument: str = "guitar", tuning: str = "standard", capo: int = 0, limit: int = 12):
    try:
        c = chordmod.Chord.parse(chord)
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    return {"chord": c.label(), "display": c.display(), "pitch_classes": c.pitch_classes,
            "shapes": shapes_for(c.label(), instrument, tuning, capo, limit)}


@app.get("/api/chord/parse", dependencies=[Depends(auth)])
def parse_chord(q: str):
    try:
        c = chordmod.Chord.parse(q)
    except ValueError as e:
        raise HTTPException(400, str(e)) from e
    return {"label": c.label(), "display": c.display(), "pitch_classes": c.pitch_classes}


@app.get("/api/qualities", dependencies=[Depends(auth)])
def qualities():
    return [{"quality": q, "suffix": v[1], "intervals": v[0]} for q, v in chordmod.QUALITIES.items()]


# ------------------------------------------------------------------ songs
def _row(song_id: str) -> db.SongRow:
    with db.session() as s:
        row = s.get(db.SongRow, song_id)
        if not row:
            raise HTTPException(404, "song not found")
        return row


@app.get("/api/songs", dependencies=[Depends(auth)])
def list_songs(q: str = "", tag: str = ""):
    with db.session() as s:
        rows = s.exec(db.select(db.SongRow).order_by(db.SongRow.created.desc())).all()
    ql = q.lower()
    out = [r for r in rows if (not ql or ql in r.title.lower() or ql in r.artist.lower()) and (not tag or tag in (r.tags or []))]
    return [r.model_dump() for r in out]


@app.post("/api/songs/upload", dependencies=[Depends(auth)])
async def upload(file: UploadFile = File(...), title: str = Form(""), artist: str = Form("")):
    ext = importers.safe_ext(file.filename or "")
    row = db.SongRow(title=title or Path(file.filename or "Untitled").stem, artist=artist, source_type="file",
                     source_ref=file.filename or "")
    with db.session() as s:
        s.add(row)
        s.commit()
        s.refresh(row)
    dest = config.song_dir(row.id) / f"source{ext}"
    size = 0
    with dest.open("wb") as f:
        while chunk := await file.read(1 << 20):
            size += len(chunk)
            if size > config.MAX_UPLOAD_MB << 20:
                f.close()
                shutil.rmtree(config.song_dir(row.id), ignore_errors=True)
                with db.session() as s:
                    s.delete(s.get(db.SongRow, row.id))
                    s.commit()
                raise HTTPException(413, f"file larger than {config.MAX_UPLOAD_MB} MB")
            f.write(chunk)
    tasks.analyze_task(row.id)
    return row.model_dump()


class ImportReq(BaseModel):
    url: str
    title: str = ""
    video: Optional[bool] = None
    lyrics: Optional[bool] = None


@app.post("/api/songs/import", dependencies=[Depends(auth)])
def import_url(req: ImportReq):
    importers.classify_url(req.url)  # validates & raises user-friendly errors early
    row = db.SongRow(title=req.title or req.url, source_type="url", source_ref=req.url, state="importing")
    with db.session() as s:
        s.add(row)
        s.commit()
        s.refresh(row)
    config.set_song_options(row.id, video=req.video, lyrics=req.lyrics)
    tasks.import_url(row.id, req.url)
    return row.model_dump()


@app.get("/api/search", dependencies=[Depends(auth)])
def search(q: str, source: str = "youtube"):
    try:
        results = importers.search(q, source)
    except importers.ImportErrorUser as e:
        raise HTTPException(400, str(e))
    with db.session() as s:
        have = {r.source_ref: r.id for r in s.exec(db.select(db.SongRow).where(db.SongRow.source_type == "url")).all()}
    for r in results:
        r["song_id"] = have.get(r["url"])
    return results


@app.get("/api/songs/{song_id}", dependencies=[Depends(auth)])
def get_song(song_id: str):
    return _row(song_id).model_dump()


class SongPatch(BaseModel):
    title: Optional[str] = None
    artist: Optional[str] = None
    tags: Optional[list[str]] = None
    favorite: Optional[bool] = None


@app.patch("/api/songs/{song_id}", dependencies=[Depends(auth)])
def patch_song(song_id: str, p: SongPatch):
    _row(song_id)
    return db.update_song(song_id, **p.model_dump(exclude_none=True)).model_dump()


@app.delete("/api/songs/{song_id}", dependencies=[Depends(auth)])
def delete_song(song_id: str):
    _row(song_id)
    with db.session() as s:
        s.delete(s.get(db.SongRow, song_id))
        for sl in s.exec(db.select(db.Setlist)).all():
            if song_id in sl.song_ids:
                sl.song_ids = [x for x in sl.song_ids if x != song_id]
                s.add(sl)
        s.commit()
    shutil.rmtree(config.SONGS_DIR / song_id, ignore_errors=True)
    return {"ok": True}


@app.get("/api/songs/{song_id}/analysis", dependencies=[Depends(auth)])
def analysis(song_id: str):
    row = _row(song_id)
    data = pipeline.merged(song_id)
    data["song"] = row.model_dump()
    data["youtube_id"] = importers.youtube_id(row.source_ref) if row.source_type == "url" else None
    if data["chords"]:
        data["simplified"] = {lv: simplify_segments(data["chords"], lv) for lv in LEVELS[1:]}
    return data


class RerunReq(BaseModel):
    stages: list[str]


@app.post("/api/songs/{song_id}/rerun", dependencies=[Depends(auth)])
def rerun(song_id: str, req: RerunReq):
    _row(song_id)
    bad = [s for s in req.stages if s not in pipeline.ALL]
    if bad:
        raise HTTPException(400, f"unknown stages {bad}")
    if any(s in pipeline.EXTRA for s in req.stages):
        tasks.extras_task(song_id, req.stages)
    else:
        tasks.analyze_task(song_id, req.stages)
    return {"queued": req.stages}


@app.get("/api/songs/{song_id}/capo", dependencies=[Depends(auth)])
def capo(song_id: str, instrument: str = "guitar", tuning: str = "standard", level: str = "advanced", transpose: int = 0):
    chords = pipeline.merged(song_id)["chords"]
    segs = exports.prepare_chords(chords, transpose, 0, level)
    return suggest_capo(segs, instrument, tuning)


# ------------------------------------------------------------------ chord edits (versioned)
class ChordSeg(BaseModel):
    start: float
    end: float
    label: str


class EditReq(BaseModel):
    chords: list[ChordSeg]
    note: str = ""


@app.put("/api/songs/{song_id}/chords", dependencies=[Depends(auth)])
def save_chords(song_id: str, req: EditReq):
    _row(song_id)
    song = pipeline.Song(song_id)
    clean = []
    for c in sorted(req.chords, key=lambda c: c.start):
        try:
            lab = chordmod.Chord.parse(c.label).label()
        except ValueError as e:
            raise HTTPException(400, f"{c.label}: {e}") from e
        if clean and clean[-1]["label"] == lab and abs(clean[-1]["end"] - c.start) < 0.05:
            clean[-1]["end"] = c.end
        else:
            clean.append({"start": round(c.start, 3), "end": round(c.end, 3), "label": lab})
    edits = song.load("edits", {"versions": [], "current": None})
    extra = pipeline.recompute_after_edit(song_id, clean)
    edits["versions"].append({"at": time.time(), "note": req.note, "chords": clean, **extra})
    edits["current"] = len(edits["versions"]) - 1
    song.save("edits", edits)
    db.update_song(song_id, key=extra["key"]["name"])
    return {"version": edits["current"], "count": len(edits["versions"])}


@app.get("/api/songs/{song_id}/chords/versions", dependencies=[Depends(auth)])
def versions(song_id: str):
    e = pipeline.Song(song_id).load("edits", {"versions": [], "current": None})
    return {"current": e["current"], "versions": [{"index": i, "at": v["at"], "note": v["note"], "chords": len(v["chords"])}
                                                  for i, v in enumerate(e["versions"])]}


class VersionReq(BaseModel):
    version: Optional[int]  # None => original analysis


@app.post("/api/songs/{song_id}/chords/version", dependencies=[Depends(auth)])
def set_version(song_id: str, req: VersionReq):
    song = pipeline.Song(song_id)
    e = song.load("edits", {"versions": [], "current": None})
    if req.version is not None and not (0 <= req.version < len(e["versions"])):
        raise HTTPException(400, "no such version")
    e["current"] = req.version
    song.save("edits", e)
    return {"current": req.version}


# ------------------------------------------------------------------ media
def _file(p: Path, media: str, name: str | None = None):
    if not p.exists():
        raise HTTPException(404, "not available")
    return FileResponse(p, media_type=media, filename=name)


@app.get("/api/songs/{song_id}/audio", dependencies=[Depends(auth)])
def audio(song_id: str):
    return _file(config.SONGS_DIR / song_id / "play.mp3", "audio/mpeg")


@app.get("/api/songs/{song_id}/video", dependencies=[Depends(auth)])
def video(song_id: str):
    return _file(config.SONGS_DIR / song_id / "video.mp4", "video/mp4")


@app.get("/api/songs/{song_id}/stems/{name}", dependencies=[Depends(auth)])
def stem(song_id: str, name: str):
    if not name.isalnum():
        raise HTTPException(400, "bad stem")
    return _file(config.SONGS_DIR / song_id / "stems" / f"{name}.mp3", "audio/mpeg")


# ------------------------------------------------------------------ exports
def _safe(name: str) -> str:
    return "".join(ch for ch in name if ch.isalnum() or ch in " -_").strip() or "song"


@app.get("/api/songs/{song_id}/export/pdf", dependencies=[Depends(auth)])
def export_pdf(song_id: str, transpose: int = 0, capo: int = 0, level: str = "advanced", bars_per_line: int = Query(4, ge=1, le=8),
               lyrics_on: bool = True, diagrams: bool = True, instrument: str = "guitar", tuning: str = "standard"):
    row = _row(song_id)
    data = pipeline.merged(song_id)
    pdf = exports.pdf_sheet(row.title, row.artist, data, transpose=transpose, capo=capo, level=level,
                            bars_per_line=bars_per_line, show_lyrics=lyrics_on, show_diagrams=diagrams,
                            instrument=instrument, tuning=tuning)
    return Response(pdf, media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="{_safe(row.title)}.pdf"'})


@app.get("/api/songs/{song_id}/export/midi", dependencies=[Depends(auth)])
def export_midi(song_id: str, kind: str = "chords", transpose: int = 0):
    row = _row(song_id)
    if kind == "notes":
        return _file(config.SONGS_DIR / song_id / "notes.mid", "audio/midi", f"{_safe(row.title)} - notes.mid")
    data = pipeline.merged(song_id)
    bpm = (data.get("beats") or {}).get("bpm") or 120
    return Response(exports.chords_midi(data["chords"], bpm, transpose), media_type="audio/midi",
                    headers={"Content-Disposition": f'attachment; filename="{_safe(row.title)} - chords.mid"'})


def _notes_for(song_id: str, source: str) -> list[dict]:
    song = pipeline.Song(song_id)
    if source == "bass":
        n = song.load("notes_bass")
    elif source == "accompaniment":
        n = song.load("notes_acc")
    else:
        n = song.load("notes")
    if n is None:
        raise HTTPException(404, "note transcription not available")
    return n


@app.get("/api/songs/{song_id}/tab", dependencies=[Depends(auth)])
def tab(song_id: str, instrument: str = "guitar", tuning: str = "standard", source: str = "mix",
        melody_only: bool = True, start: float = 0.0, end: float = 0.0):
    notes = _notes_for(song_id, source)
    if end > start:
        notes = [n for n in notes if start <= n["start"] < end]
    beats = pipeline.Song(song_id).load("beats", {})
    lo, hi = (28, 67) if instrument == "bass" else (40, 88)
    tabbed, txt = exports.notes_tab(notes, beats, instrument, tuning, lo, hi, melody_only)
    return {"text": txt, "notes": len(tabbed)}


@app.get("/api/songs/{song_id}/export/musicxml", dependencies=[Depends(auth)])
def export_musicxml(song_id: str, source: str = "mix", melody_only: bool = True):
    row = _row(song_id)
    notes = _notes_for(song_id, source)
    if melody_only:
        notes = exports._skyline([n for n in notes if 40 <= n["pitch"] <= 88])
    xml = exports.musicxml(notes, pipeline.Song(song_id).load("beats", {}), row.title)
    return Response(xml, media_type="application/vnd.recordare.musicxml+xml",
                    headers={"Content-Disposition": f'attachment; filename="{_safe(row.title)}.musicxml"'})


@app.get("/api/songs/{song_id}/export/audio", dependencies=[Depends(auth)])
def export_audio(song_id: str, mix: str = "", fmt: str = "mp3", semitones: float = 0.0, speed: float = 1.0):
    """mix = 'vocals:0,drums:1,bass:0.8,other:1' (empty => full song)."""
    row = _row(song_id)
    if fmt not in ("mp3", "wav"):
        raise HTTPException(400, "fmt must be mp3 or wav")
    gains = None
    if mix:
        gains = {}
        for part in mix.split(","):
            k, _, v = part.partition(":")
            gains[k.strip()] = float(v or 1)
    try:
        p = exports.render_mix(config.SONGS_DIR / song_id, gains, fmt, semitones, max(0.25, min(2.0, speed)))
    except RuntimeError as e:
        raise HTTPException(500, str(e)) from e
    label = "full" if not gains else "+".join(k for k, g in gains.items() if g > 0)
    return FileResponse(p, media_type="audio/mpeg" if fmt == "mp3" else "audio/wav",
                        filename=f"{_safe(row.title)} - {label}.{fmt}")


@app.get("/api/songs/{song_id}/export/json", dependencies=[Depends(auth)])
def export_json(song_id: str):
    row = _row(song_id)
    return Response(json.dumps(pipeline.merged(song_id), indent=1), media_type="application/json",
                    headers={"Content-Disposition": f'attachment; filename="{_safe(row.title)}.json"'})


@app.get("/api/songs/{song_id}/export/txt", dependencies=[Depends(auth)])
def export_txt(song_id: str, transpose: int = 0, capo: int = 0, level: str = "advanced"):
    data = pipeline.merged(song_id)
    chords = exports.prepare_chords(data["chords"], transpose, capo, level)
    bars = exports.chords_per_bar(chords, data.get("beats") or {})
    lines = []
    for i in range(0, len(bars), 4):
        lines.append("| " + " | ".join(" ".join(x or "." for x in b).ljust(12) for b in bars[i:i + 4]) + " |")
    return PlainTextResponse("\n".join(lines))


# ------------------------------------------------------------------ setlists
class SetlistIn(BaseModel):
    name: str
    notes: str = ""
    song_ids: list[str] = []
    settings: dict = {}


@app.get("/api/setlists", dependencies=[Depends(auth)])
def setlists():
    with db.session() as s:
        return [r.model_dump() for r in s.exec(db.select(db.Setlist).order_by(db.Setlist.updated.desc())).all()]


@app.post("/api/setlists", dependencies=[Depends(auth)])
def create_setlist(body: SetlistIn):
    row = db.Setlist(**body.model_dump())
    with db.session() as s:
        s.add(row)
        s.commit()
        s.refresh(row)
        return row.model_dump()


@app.put("/api/setlists/{sid}", dependencies=[Depends(auth)])
def update_setlist(sid: str, body: SetlistIn):
    with db.session() as s:
        row = s.get(db.Setlist, sid)
        if not row:
            raise HTTPException(404, "setlist not found")
        for k, v in body.model_dump().items():
            setattr(row, k, v)
        row.updated = time.time()
        s.add(row)
        s.commit()
        s.refresh(row)
        return row.model_dump()


@app.delete("/api/setlists/{sid}", dependencies=[Depends(auth)])
def delete_setlist(sid: str):
    with db.session() as s:
        row = s.get(db.Setlist, sid)
        if row:
            s.delete(row)
            s.commit()
    return {"ok": True}


# ------------------------------------------------------------------ chord sheets
class SheetIn(BaseModel):
    id: str
    title: str = ""
    artist: str = ""
    key: str = ""
    text: str = ""
    song_id: Optional[str] = None
    capo: int = 0
    updated: float = 0


@app.get("/api/sheets", dependencies=[Depends(auth)])
def list_sheets():
    with db.session() as s:
        return [r.model_dump() for r in s.exec(db.select(db.SheetRow).order_by(db.SheetRow.updated.desc())).all()]


@app.get("/api/sheets/{sid}", dependencies=[Depends(auth)])
def get_sheet(sid: str):
    with db.session() as s:
        row = s.get(db.SheetRow, sid)
        if not row:
            raise HTTPException(404, "sheet not found")
        return row.model_dump()


@app.put("/api/sheets/{sid}", dependencies=[Depends(auth)])
def put_sheet(sid: str, body: SheetIn):
    if body.id != sid or not sid.replace("-", "").isalnum() or len(sid) > 40:
        raise HTTPException(400, "bad id")
    with db.session() as s:
        row = s.get(db.SheetRow, sid)
        if row and row.updated > (body.updated or 0):
            return row.model_dump()  # server copy is newer: keep it (client pulls on next sync)
        data = body.model_dump()
        data["updated"] = body.updated or time.time()
        row = row or db.SheetRow(id=sid)
        for k, v in data.items():
            setattr(row, k, v)
        s.add(row)
        s.commit()
        s.refresh(row)
        return row.model_dump()


@app.delete("/api/sheets/{sid}", dependencies=[Depends(auth)])
def delete_sheet(sid: str):
    with db.session() as s:
        row = s.get(db.SheetRow, sid)
        if row:
            s.delete(row)
            s.commit()
    return {"ok": True}


@app.get("/api/songs/{song_id}/chordpro", dependencies=[Depends(auth)])
def song_chordpro(song_id: str):
    """Build a ChordPro sheet from the analysis: lyrics with chords on the words they land on."""
    row = _row(song_id)
    data = pipeline.merged(song_id)
    return {"title": row.title, "artist": row.artist, **exports.chordpro(row.title, row.artist, data)}


class LyricsText(BaseModel):
    text: str


@app.post("/api/songs/{song_id}/chordpro_from_text", dependencies=[Depends(auth)])
def chordpro_from_text(song_id: str, body: LyricsText):
    """Place the song's detected chords on lyrics the user pasted/imported."""
    from .analysis.lyrics_align import place_chords
    from .theory.key import key_uses_flats
    if not body.text.strip():
        raise HTTPException(400, "no lyrics text")
    if len(body.text) > 50_000:
        raise HTTPException(413, "lyrics text too long")
    row = _row(song_id)
    data = pipeline.merged(song_id)
    if not data["chords"]:
        raise HTTPException(409, "song has no chords yet")
    kd = data.get("key") or {}
    flats = key_uses_flats(kd["root"], kd["mode"]) if "root" in kd else False
    res = place_chords(body.text, data["chords"], pipeline.Song(song_id).load("lyrics"),
                       (data.get("audio") or {}).get("duration", 0), flats)
    key = (chordmod.note_name(kd["root"], flats) + ("m" if kd["mode"] == "minor" else "")) if "root" in kd else ""
    head = [f"{{title: {row.title}}}"] + ([f"{{artist: {row.artist}}}"] if row.artist else []) + ([f"{{key: {key}}}"] if key else [])
    return {"title": row.title, "artist": row.artist, "key": key, "text": "\n".join(head) + "\n\n" + res["body"],
            "mode": res["mode"], "matched": res["matched"], "words": res["words"]}


@app.post("/api/songs/{song_id}/word_times", dependencies=[Depends(auth)])
def sheet_word_times(song_id: str, body: LyricsText):
    """Per-word timing of a chord sheet's lyrics against the song audio (karaoke mode)."""
    from .analysis.lyrics_align import word_times
    _row(song_id)
    data = pipeline.merged(song_id)
    return word_times(body.text, pipeline.Song(song_id).load("lyrics"), data["chords"] or [],
                      (data.get("audio") or {}).get("duration", 0))


# ------------------------------------------------------------------ notes per instrument part (sheet music)
PART_SOURCES = {
    "vocals": ["notes_vocals"], "piano": ["notes_piano", "notes_acc", "notes"],
    "acoustic": ["notes_rhythmguitar", "notes_guitar", "notes_acc", "notes"],
    "electric": ["notes_leadguitar", "notes_guitar", "notes_acc", "notes"],
    "bass": ["notes_bass"], "drums": ["notes_drums"],
}


def _part_notes(song_id: str, part: str) -> tuple[list[dict] | None, str | None]:
    from .analysis.voice import melody
    song = pipeline.Song(song_id)
    for src in PART_SOURCES.get(part, []):
        n = song.load(src)
        if n:
            return n, src
    if part == "vocals" and song.load("notes"):
        return melody(song.load("notes")), "notes (top line)"
    if part == "bass" and song.load("notes"):
        return [x for x in song.load("notes") if x["pitch"] < 52], "notes (low register)"
    return None, None


@app.get("/api/songs/{song_id}/parts", dependencies=[Depends(auth)])
def parts(song_id: str):
    _row(song_id)
    out = {}
    for p in PART_SOURCES:
        n, src = _part_notes(song_id, p)
        out[p] = {"available": bool(n), "source": src, "notes": len(n or [])}
    return out


@app.get("/api/songs/{song_id}/notes/{part}", dependencies=[Depends(auth)])
def part_notes(song_id: str, part: str):
    _row(song_id)
    if part not in PART_SOURCES:
        raise HTTPException(400, "unknown part")
    n, src = _part_notes(song_id, part)
    if n is None:
        raise HTTPException(404, f"no transcription for {part} yet (needs stems)")
    return {"part": part, "source": src, "notes": n}


# ------------------------------------------------------------------ singing -> key + chords
@app.post("/api/voice", dependencies=[Depends(auth)])
async def voice_upload(file: UploadFile = File(...), bpm: float = Form(90), beats_per_bar: int = Form(4),
                       offset: float = Form(0.0), title: str = Form("My melody"), chords_per_bar: int = Form(1)):
    """A sung melody recorded over the app's click: transcribe, find key/scale, write chords, keep as a song."""
    ext = importers.safe_ext(file.filename or "voice.webm")
    row = db.SongRow(title=title, source_type="voice", source_ref="sing")
    with db.session() as s:
        s.add(row)
        s.commit()
        s.refresh(row)
    dest = config.song_dir(row.id) / f"source{ext}"
    dest.write_bytes(await file.read())
    tasks.voice_task(row.id, float(bpm), int(beats_per_bar), float(offset), int(chords_per_bar))
    return db.SongRow.model_validate(_row(row.id)).model_dump()


# ------------------------------------------------------------------ admin
@app.post("/api/admin/update-ytdlp", dependencies=[Depends(auth)])
def admin_update_ytdlp():
    return {"result": importers.update_ytdlp()}


# ------------------------------------------------------------------ static frontend (single-container / dev mode)
_dist = os.environ.get("CHORDLAB_FRONTEND_DIST")
if _dist and Path(_dist).exists():
    app.mount("/", StaticFiles(directory=_dist, html=True), name="web")
