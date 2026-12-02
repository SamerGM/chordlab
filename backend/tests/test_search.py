"""Search endpoint parses yt-dlp's flat JSON and marks songs already in the library (network mocked)."""
import json
import subprocess

from fastapi.testclient import TestClient


def test_search_parses_and_marks_library(monkeypatch):
    from chordlab import api, db, importers
    fake = {"entries": [
        {"id": "abc123", "title": "ترنيمة آتي إليك", "channel": "Better Life", "duration": 228, "view_count": 1200000},
        {"id": "zzz999", "title": "Other", "uploader": "X", "duration": 61, "url": "https://www.youtube.com/watch?v=zzz999"},
    ]}

    def run(cmd, **kw):
        assert any(str(c).startswith("ytsearch") for c in cmd)
        return subprocess.CompletedProcess(cmd, 0, json.dumps(fake), "")
    monkeypatch.setattr(importers.subprocess, "run", run)
    with db.session() as s:
        row = db.SongRow(title="have it", source_type="url", source_ref="https://www.youtube.com/watch?v=abc123")
        s.add(row)
        s.commit()
        s.refresh(row)
    c = TestClient(api.app)
    h = {"Authorization": f"Bearer {api.config.TOKEN}"} if api.config.TOKEN else {}
    r = c.get("/api/search", params={"q": "ترنيمة", "source": "youtube"}, headers=h)
    assert r.status_code == 200, r.text
    res = r.json()
    assert res[0]["url"] == "https://www.youtube.com/watch?v=abc123"
    assert res[0]["thumbnail"].startswith("https://i.ytimg.com/vi/abc123/")
    assert res[0]["song_id"] == row.id and res[1]["song_id"] is None
    assert res[0]["duration"] == 228 and res[0]["channel"] == "Better Life"


def test_song_options(tmp_path, monkeypatch):
    from chordlab import config
    config.set_song_options("optsong", video=False, lyrics=None)
    assert config.song_option("optsong", "video", True) is False
    assert config.song_option("optsong", "lyrics", True) is True
