from __future__ import annotations

import os
from pathlib import Path

DATA_DIR = Path(os.environ.get("CHORDLAB_DATA", Path(__file__).resolve().parents[2] / "data"))
SONGS_DIR = DATA_DIR / "songs"
MODELS_DIR = Path(os.environ.get("CHORDLAB_MODELS", DATA_DIR / "models"))
DB_PATH = DATA_DIR / "chordlab.db"
QUEUE_PATH = DATA_DIR / "queue.db"

TOKEN = os.environ.get("CHORDLAB_TOKEN", "")  # empty => auth disabled (dev only)
MAX_DURATION_S = int(os.environ.get("CHORDLAB_MAX_DURATION", 15 * 60))
MAX_UPLOAD_MB = int(os.environ.get("CHORDLAB_MAX_UPLOAD_MB", 500))

DEMUCS_MODEL = os.environ.get("CHORDLAB_DEMUCS_MODEL", "htdemucs")  # or htdemucs_6s
WHISPER_MODEL = os.environ.get("CHORDLAB_WHISPER_MODEL", "small")
AUTO_STEMS = os.environ.get("CHORDLAB_AUTO_STEMS", "1") == "1"
AUTO_LYRICS = os.environ.get("CHORDLAB_AUTO_LYRICS", "1") == "1"
KARAOKE_MODEL = os.environ.get("CHORDLAB_KARAOKE_MODEL", "UVR_MDXNET_KARA_2.onnx")  # lead vs backing vocals
AUTO_ADVANCED_STEMS = os.environ.get("CHORDLAB_AUTO_ADVANCED_STEMS", "0") == "1"  # heavy: ~2-3x song length on CPU
KEEP_VIDEO = os.environ.get("CHORDLAB_KEEP_VIDEO", "1") == "1"  # keep a 480p video for in-sync playback
THREADS = int(os.environ.get("CHORDLAB_THREADS", os.cpu_count() or 2))

for d in (DATA_DIR, SONGS_DIR, MODELS_DIR):
    d.mkdir(parents=True, exist_ok=True)


def song_dir(song_id: str) -> Path:
    p = SONGS_DIR / song_id
    p.mkdir(parents=True, exist_ok=True)
    return p


def song_option(song_id: str, name: str, default):
    """Per-song import choices (keep video, transcribe lyrics) saved by the app; falls back to the server default."""
    import json
    f = SONGS_DIR / song_id / "options.json"
    try:
        v = json.loads(f.read_text()).get(name)
    except Exception:  # noqa: BLE001
        v = None
    return default if v is None else v


def set_song_options(song_id: str, **opts) -> None:
    import json
    f = song_dir(song_id) / "options.json"
    cur = {}
    if f.exists():
        try:
            cur = json.loads(f.read_text())
        except Exception:  # noqa: BLE001
            cur = {}
    cur.update({k: v for k, v in opts.items() if v is not None})
    f.write_text(json.dumps(cur))
