"""Lyrics flow: score candidates, use pasted lyrics (timed against the singing), edit lines, restore AI, locks, library."""
from fastapi.testclient import TestClient


def _song():
    from chordlab import db
    from chordlab.analysis import pipeline
    with db.session() as s:
        row = db.SongRow(title="آتي إليك", source_type="file", source_ref="x.mp3", state="ready")
        s.add(row); s.commit(); s.refresh(row)
    song = pipeline.Song(row.id)
    song.dir.mkdir(parents=True, exist_ok=True)
    words = "آتي إليك يا يسوع بكل قلبي وكياني أنت".split()
    heard = {"language": "ar", "lines": [
        {"start": 1.0, "end": 4.0, "text": " ".join(words[:4]), "words": [{"start": 1.0 + i * 0.7, "end": 1.6 + i * 0.7, "word": w} for i, w in enumerate(words[:4])]},
        {"start": 5.0, "end": 8.0, "text": " ".join(words[4:]), "words": [{"start": 5.0 + i * 0.7, "end": 5.6 + i * 0.7, "word": w} for i, w in enumerate(words[4:])]},
    ]}
    song.save("lyrics", heard)
    song.save("audio", {"duration": 10.0, "tuning": 0.0, "peaks": []})
    song.save("chords", [{"start": 0, "end": 5, "label": "D:maj"}, {"start": 5, "end": 10, "label": "A:maj"}])
    return row.id


def test_lyrics_flow():
    from chordlab import api
    sid = _song()
    c = TestClient(api.app, headers={"Authorization": f"Bearer {api.config.TOKEN}"} if api.config.TOKEN else {})
    good = "[Verse]\nآتي إليكَ يا يسوعُ\nبكلِّ قلبي وكياني أنتَ"
    r = c.post(f"/api/songs/{sid}/lyrics/score", json={"texts": [good, "كلمات أخرى تماما لا علاقة لها"]})
    assert r.status_code == 200, r.text
    sc = r.json()
    assert sc[0]["matched"] >= 0.8 and sc[1]["matched"] < 0.3

    r = c.put(f"/api/songs/{sid}/lyrics", json={"text": good, "source": "st-takla", "url": "https://st-takla.org/x"})
    assert r.status_code == 200, r.text
    ly = r.json()
    assert ly["lines"][0]["section"] == "Verse"
    assert ly["lines"][0]["words"][0]["word"] == "آتي" and abs(ly["lines"][0]["words"][0]["start"] - 1.0) < 0.01
    a = c.get(f"/api/songs/{sid}/analysis").json()
    assert a["lyrics_meta"]["source"] == "st-takla" and a["lyrics_meta"]["confirmed"]

    lines = ly["lines"]
    lines[1]["words"] = lines[1]["words"][:2]  # delete words
    r = c.put(f"/api/songs/{sid}/lyrics/lines", json={"lines": lines})
    assert r.status_code == 200 and len(r.json()["lines"][1]["words"]) == 2

    r = c.post(f"/api/songs/{sid}/lyrics/restore")
    assert r.status_code == 200 and r.json()["lines"][1]["words"][0]["word"] == "بكل"
    assert c.get(f"/api/songs/{sid}/analysis").json()["lyrics_meta"]["source"] == "ai"

    r = c.put(f"/api/songs/{sid}/locks", json={"words": True})
    assert r.json() == {"chords": False, "words": True}


def test_lyrics_library_and_fetch_guard(tmp_path, monkeypatch):
    from chordlab import api, config
    monkeypatch.setattr(config, 'DATA_DIR', tmp_path)
    c = TestClient(api.app, headers={"Authorization": f"Bearer {api.config.TOKEN}"} if api.config.TOKEN else {})
    r = c.post("/api/lyrics_library", json=[{"title": "آتي إليك", "text": "آتي إليك يا يسوع\nبكل قلبي", "source": "easyworship"},
                                              {"title": "Amazing Grace", "text": "Amazing grace how sweet the sound", "source": "openlyrics"}])
    assert r.json()["added"] == 2
    assert c.post("/api/lyrics_library", json=[{"title": "Amazing Grace", "text": "Amazing grace how sweet the sound"}]).json()["added"] == 0
    hits = c.get("/api/lyrics_library", params={"q": "يسوع"}).json()
    assert hits and hits[0]["title"] == "آتي إليك"
    assert c.get("/api/fetch", params={"url": "https://evil.example.com/"}).status_code == 400
    assert c.get("/api/fetch", params={"url": "http://lrclib.net/api/search"}).status_code == 400
