"""Lyrics transcription with faster-whisper (word timestamps) and chord alignment."""
from __future__ import annotations

import threading

from .. import config
from ..theory.chords import Chord

_model = None
_lock = threading.Lock()


def available() -> bool:
    try:
        import faster_whisper  # noqa: F401
        return True
    except Exception:  # noqa: BLE001
        return False


def _load():
    global _model
    with _lock:
        if _model is None:
            from faster_whisper import WhisperModel
            flat = config.MODELS_DIR / f"whisper-{config.WHISPER_MODEL}"   # desktop app: pre-downloaded folder
            _model = WhisperModel(str(flat) if (flat / "model.bin").exists() else config.WHISPER_MODEL, device="cpu", compute_type="int8",
                                  download_root=str(config.MODELS_DIR / "whisper"), cpu_threads=config.THREADS)
    return _model


def transcribe(path: str, language: str | None = None) -> dict:
    model = _load()
    segments, info = model.transcribe(path, language=language, word_timestamps=True, vad_filter=True,
                                      beam_size=5, condition_on_previous_text=False)
    lines = []
    for seg in segments:
        words = [{"start": round(w.start, 3), "end": round(w.end, 3), "word": w.word.strip(), "p": round(float(w.probability), 2)}
                 for w in (seg.words or []) if w.word.strip()]
        if words:
            lines.append({"start": words[0]["start"], "end": words[-1]["end"], "text": seg.text.strip(), "words": words})
    return {"language": info.language, "language_probability": round(info.language_probability, 3), "lines": lines}


def align_chords(lines: list[dict], chords: list[dict]) -> list[dict]:
    """Attach chord changes to the word they land on (for chord-over-lyrics sheets)."""
    changes = [c for c in chords if not Chord.parse(c["label"]).is_none]
    out = []
    ci = 0
    for line in lines:
        words = []
        for w in line["words"]:
            attached = []
            while ci < len(changes) and changes[ci]["start"] < w["end"]:
                if changes[ci]["start"] >= line["start"] - 1.0:
                    attached.append(changes[ci]["label"])
                ci += 1
            words.append({**w, "chords": attached})
        out.append({**line, "words": words})
    return out
