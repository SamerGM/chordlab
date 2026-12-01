"""Smart capo: rank capo positions by how easy the song's chords become."""
from __future__ import annotations

from .chords import Chord
from .shapes import best_shape_difficulty


def suggest_capo(segments: list[dict], instrument: str = "guitar", tuning: str = "standard", max_capo: int = 9) -> list[dict]:
    if instrument not in ("guitar", "ukulele", "mandolin", "banjo"):
        return []
    weights: dict[str, float] = {}
    for s in segments:
        c = Chord.parse(s["label"])
        if c.is_none:
            continue
        weights[c.label()] = weights.get(c.label(), 0.0) + (s["end"] - s["start"])
    total = sum(weights.values()) or 1.0
    ranking = []
    for capo in range(0, max_capo + 1):
        score = 0.0
        worst = 0.0
        for lab, w in weights.items():
            d = best_shape_difficulty(lab, instrument, tuning, capo, max_base_fret=5)
            score += d * w / total
            worst = max(worst, d)
        score += capo * 0.15 + worst * 0.05  # prefer lower capo, penalise one nasty chord
        shapes = {lab: Chord.parse(lab).transpose(-capo).display() for lab in weights}
        ranking.append({"capo": capo, "score": round(score, 2), "play_as": shapes})
    ranking.sort(key=lambda r: r["score"])
    return ranking[:5]
