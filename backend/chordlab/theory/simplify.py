"""Skill-level chord simplification (advanced -> intermediate -> beginner)."""
from __future__ import annotations

from .chords import Chord

LEVELS = ("advanced", "intermediate", "beginner")

_INTERMEDIATE = {
    "9": "7", "11": "7", "13": "7", "7b9": "7", "7#9": "7", "7#11": "7", "7b13": "7",
    "maj9": "maj7", "maj13": "maj7", "maj7#11": "maj7",
    "min9": "min7", "min11": "min7", "min13": "min7",
    "add9": "maj", "add11": "maj", "madd9": "min", "69": "maj6", "m69": "min6",
    "9sus4": "7sus4", "aug7": "7", "minmaj7": "min",
}

_BEGINNER_FAMILY = {"maj": "maj", "dom": "maj", "aug": "maj", "sus": "maj", "pow": "maj",
                    "min": "min", "dim": "min"}


def simplify_chord(chord: Chord, level: str) -> Chord:
    if chord.is_none or level == "advanced":
        return chord
    if level == "intermediate":
        return chord.with_quality(_INTERMEDIATE.get(chord.quality, chord.quality))
    if level == "beginner":
        # dominant 7ths are common and easy in open position: keep plain "7"
        if chord.quality in ("7", "9", "13", "7sus4"):
            return chord.without_bass().with_quality("7")
        return chord.without_bass().with_quality(_BEGINNER_FAMILY[chord.family])
    raise ValueError(level)


def simplify_label(label: str, level: str) -> str:
    return simplify_chord(Chord.parse(label), level).label()


def simplify_segments(segments: list[dict], level: str) -> list[dict]:
    """Simplify labels and merge consecutive identical chords."""
    out: list[dict] = []
    for seg in segments:
        lab = simplify_label(seg["label"], level)
        if out and out[-1]["label"] == lab:
            out[-1]["end"] = seg["end"]
            continue
        out.append({**seg, "label": lab})
    return out
