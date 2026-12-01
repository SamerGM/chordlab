"""End-to-end: synthetic song -> upload -> full core analysis -> edits -> exports."""
import os
import sys
import tempfile
from pathlib import Path

import pytest

DATA = tempfile.mkdtemp(prefix="chordlab-test-")
os.environ.update(CHORDLAB_DATA=DATA, CHORDLAB_IMMEDIATE="1", CHORDLAB_AUTO_STEMS="0", CHORDLAB_AUTO_LYRICS="0", CHORDLAB_TOKEN="t0k")

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))

from fastapi.testclient import TestClient  # noqa: E402

from chordlab.api import app  # noqa: E402

H = {"Authorization": "Bearer t0k"}


@pytest.fixture(scope="module")
def client():
    return TestClient(app)


@pytest.fixture(scope="module")
def song(client):
    import soundfile as sf
    from synth import PROGRESSION, SR, render
    audio, _ = render()
    p = Path(DATA) / "synth.wav"
    sf.write(p, audio, SR)
    with p.open("rb") as f:
        r = client.post("/api/songs/upload", headers=H, files={"file": ("synth.wav", f, "audio/wav")}, data={"title": "Synth"})
    assert r.status_code == 200, r.text
    return r.json()["id"], PROGRESSION


def test_auth_required(client):
    assert client.get("/api/songs").status_code == 401
    assert client.get("/api/songs", headers=H).status_code == 200
    assert client.get("/api/health").status_code == 200


def test_drm_links_rejected(client):
    r = client.post("/api/songs/import", headers=H, json={"url": "https://open.spotify.com/track/abc"})
    assert r.status_code == 400 and "DRM" in r.json()["detail"]


def test_analysis(client, song):
    sid, prog = song
    row = client.get(f"/api/songs/{sid}", headers=H).json()
    assert row["state"] == "ready", row
    a = client.get(f"/api/songs/{sid}/analysis", headers=H).json()
    for stage in ("decode", "beats", "chords", "notes", "refine", "key", "sections", "harmony"):
        assert a["status"][stage]["status"] == "done", (stage, a["status"][stage])
    assert a["key"]["name"] in ("C major", "A minor")
    assert 95 <= a["beats"]["bpm"] <= 105
    roots = [lab.split(":")[0] for lab in prog]
    found = [c["label"].split(":")[0] for c in a["chords"] if c["label"] != "N"]
    # every chord root of the progression is found, in order
    it = iter(found)
    assert all(r in it for r in roots)
    assert set(a["simplified"]) == {"intermediate", "beginner"}
    assert a["harmony"]["segments"][0]["numeral"]


def test_edit_versions(client, song):
    sid, _ = song
    a = client.get(f"/api/songs/{sid}/analysis", headers=H).json()
    chords = [{"start": c["start"], "end": c["end"], "label": c["label"]} for c in a["chords"]]
    chords[1]["label"] = "Am7"
    r = client.put(f"/api/songs/{sid}/chords", headers=H, json={"chords": chords})
    assert r.status_code == 200 and r.json()["version"] == 0
    a2 = client.get(f"/api/songs/{sid}/analysis", headers=H).json()
    assert a2["chords"][1]["label"] == "A:min7" and a2["edit_version"] == 0
    assert client.post(f"/api/songs/{sid}/chords/version", headers=H, json={"version": None}).status_code == 200
    a3 = client.get(f"/api/songs/{sid}/analysis", headers=H).json()
    assert a3["edit_version"] is None
    bad = client.put(f"/api/songs/{sid}/chords", headers=H, json={"chords": [{"start": 0, "end": 1, "label": "Qmaj"}]})
    assert bad.status_code == 400


@pytest.mark.parametrize("path,ctype", [
    ("export/pdf?transpose=2&capo=2&level=beginner", "application/pdf"),
    ("export/midi", "audio/midi"), ("export/midi?kind=notes", "audio/midi"),
    ("export/musicxml", "musicxml"), ("export/txt", "text/plain"), ("export/json", "application/json"),
    ("export/audio?fmt=mp3&semitones=-2&speed=0.9", "audio/mpeg"), ("export/audio?fmt=wav", "audio/wav"),
    ("audio", "audio/mpeg"), ("tab?melody_only=false", "application/json"),
    ("capo", "application/json"),
])
def test_exports(client, song, path, ctype):
    sid, _ = song
    r = client.get(f"/api/songs/{sid}/{path}", headers=H)
    assert r.status_code == 200, r.text[:300]
    assert ctype in r.headers["content-type"]
    assert len(r.content) > 50


def test_video_upload_and_range(client):
    import subprocess
    src = Path(DATA) / "vid.mp4"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "testsrc=size=640x360:rate=25", "-f", "lavfi",
                    "-i", "sine=f=220", "-t", "12", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", str(src)], check=True)
    with src.open("rb") as f:
        sid = client.post("/api/songs/upload", headers=H, files={"file": ("vid.mp4", f, "video/mp4")}).json()["id"]
    a = client.get(f"/api/songs/{sid}/analysis", headers=H).json()
    assert a["video"] is True and a["youtube_id"] is None
    r = client.get(f"/api/songs/{sid}/video", headers={**H, "Range": "bytes=0-99"})
    assert r.status_code == 206 and len(r.content) == 100 and r.headers["content-type"] == "video/mp4"
    client.delete(f"/api/songs/{sid}", headers=H)


def test_token_query_param_for_media(client, song):
    sid, _ = song
    assert client.get(f"/api/songs/{sid}/audio?token=t0k").status_code == 200


def test_shapes_endpoint(client):
    r = client.get("/api/shapes?chord=Cmaj7&instrument=ukulele", headers=H).json()
    assert r["display"] == "Cmaj7" and r["shapes"]
    assert client.get("/api/shapes?chord=Hx", headers=H).status_code == 400


def test_setlists(client, song):
    sid, _ = song
    s = client.post("/api/setlists", headers=H, json={"name": "Gig", "song_ids": [sid]}).json()
    s["settings"] = {sid: {"transpose": 2}}
    r = client.put(f"/api/setlists/{s['id']}", headers=H, json=s).json()
    assert r["settings"][sid]["transpose"] == 2
    assert any(x["id"] == s["id"] for x in client.get("/api/setlists", headers=H).json())
    client.delete(f"/api/setlists/{s['id']}", headers=H)


def test_chordpro_and_sheets(client, song):
    sid, _ = song
    # chord-only sheet (no lyrics yet)
    r = client.get(f"/api/songs/{sid}/chordpro", headers=H).json()
    assert r["text"].startswith("{title: Synth}") and "[C]" in r["text"]
    # add Arabic lyrics as if Whisper produced them, then the sheet places chords on words
    from chordlab.analysis.pipeline import Song
    words = ["يسوع", "فادي", "حياتي", "يسوع", "يا", "من", "فيك", "نجاتي"]
    Song(sid).save("lyrics", {"language": "ar", "language_probability": 0.99, "lines": [
        {"start": 0.0, "end": 4.6, "text": " ".join(words[:3]), "words": [{"start": i * 1.5, "end": i * 1.5 + 1.2, "word": w} for i, w in enumerate(words[:3])]},
        {"start": 4.8, "end": 9.5, "text": " ".join(words[3:]), "words": [{"start": 4.8 + i * 0.9, "end": 5.5 + i * 0.9, "word": w} for i, w in enumerate(words[3:])]},
    ]})
    txt = client.get(f"/api/songs/{sid}/chordpro", headers=H).json()["text"]
    assert "[C]يسوع" in txt and "يا" in txt
    sheet = {"id": "abc123", "title": "Test", "text": txt, "updated": 100.0}
    assert client.put("/api/sheets/abc123", headers=H, json=sheet).status_code == 200
    older = {**sheet, "text": "old", "updated": 50.0}
    assert client.put("/api/sheets/abc123", headers=H, json=older).json()["text"] == txt  # newer server copy wins
    assert client.get("/api/sheets", headers=H).json()[0]["id"] == "abc123"
    assert client.delete("/api/sheets/abc123", headers=H).status_code == 200
    assert client.get("/api/sheets/abc123", headers=H).status_code == 404


def test_cors_for_android_app(client):
    r = client.options("/api/songs", headers={"Origin": "https://localhost", "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "authorization"})
    assert r.status_code == 200 and r.headers["access-control-allow-origin"] in ("*", "https://localhost")


def test_delete_song(client, song):
    sid, _ = song
    assert client.delete(f"/api/songs/{sid}", headers=H).status_code == 200
    assert client.get(f"/api/songs/{sid}", headers=H).status_code == 404
