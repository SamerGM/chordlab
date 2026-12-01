"""Polyphonic note transcription with Spotify Basic Pitch (ONNX)."""
from __future__ import annotations

import logging
from pathlib import Path

log = logging.getLogger(__name__)


def available() -> bool:
    try:
        import basic_pitch  # noqa: F401
        return True
    except Exception:  # noqa: BLE001
        return False


def transcribe(path: str | Path, onset_threshold: float = 0.5, frame_threshold: float = 0.3,
               min_note_ms: float = 80, min_hz: float | None = None, max_hz: float | None = None) -> dict:
    """Return {"notes": [{start,end,pitch,velocity}], "midi_path": optional}."""
    import logging as _l
    _l.getLogger("root").setLevel(_l.ERROR)
    from basic_pitch import ICASSP_2022_MODEL_PATH
    from basic_pitch.inference import predict
    _, midi, events = predict(str(path), ICASSP_2022_MODEL_PATH, onset_threshold=onset_threshold,
                              frame_threshold=frame_threshold, minimum_note_length=min_note_ms,
                              minimum_frequency=min_hz, maximum_frequency=max_hz, melodia_trick=True)
    notes = [{"start": round(float(s), 4), "end": round(float(e), 4), "pitch": int(p),
              "velocity": round(float(a), 3)} for s, e, p, a, *_ in events]
    notes.sort(key=lambda n: (n["start"], n["pitch"]))
    return {"notes": notes, "midi": midi}
