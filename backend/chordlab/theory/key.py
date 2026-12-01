"""Key detection from chord segments (optionally blended with chroma)."""
from __future__ import annotations

import numpy as np

from .chords import Chord, FLAT_NAMES, SHARP_NAMES

# Krumhansl-Kessler profiles
MAJOR = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
MINOR = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])


def chord_pc_profile(segments: list[dict], start: float | None = None, end: float | None = None) -> np.ndarray:
    prof = np.zeros(12)
    for s in segments:
        a, b = s["start"], s["end"]
        if start is not None:
            a, b = max(a, start), min(b, end)
        dur = b - a
        if dur <= 0:
            continue
        c = Chord.parse(s["label"])
        if c.is_none:
            continue
        for i, pc in enumerate(c.pitch_classes):
            prof[pc] += dur * (1.5 if pc == c.root else 1.0)
    return prof


def _corr(a: np.ndarray, b: np.ndarray) -> float:
    a = a - a.mean()
    b = b - b.mean()
    d = np.linalg.norm(a) * np.linalg.norm(b)
    return float(a @ b / d) if d else 0.0


def estimate_key(profile: np.ndarray) -> dict:
    scores = []
    for r in range(12):
        scores.append((_corr(profile, np.roll(MAJOR, r)), r, "major"))
        scores.append((_corr(profile, np.roll(MINOR, r)), r, "minor"))
    scores.sort(reverse=True)
    best, second = scores[0], scores[1]
    root, mode = best[1], best[2]
    return {"root": root, "mode": mode, "name": key_name(root, mode),
            "confidence": round(max(0.0, best[0] - second[0]) * 5 + best[0] * 0.5, 3),
            "alternatives": [{"name": key_name(r, m), "score": round(s, 3)} for s, r, m in scores[1:4]]}


def key_name(root: int, mode: str) -> str:
    flats = key_uses_flats(root, mode)
    n = (FLAT_NAMES if flats else SHARP_NAMES)[root]
    return f"{n} {'major' if mode == 'major' else 'minor'}"


def key_uses_flats(root: int, mode: str) -> bool:
    major_root = root if mode == "major" else (root + 3) % 12
    return FLAT_NAMES[major_root] in {"F", "Bb", "Eb", "Ab", "Db"}


def detect_key(segments: list[dict], chroma: np.ndarray | None = None) -> dict:
    prof = chord_pc_profile(segments)
    if chroma is not None and chroma.size:
        c = chroma.sum(axis=1) if chroma.ndim == 2 else chroma
        if c.sum() > 0 and prof.sum() > 0:
            prof = prof / prof.sum() * 0.7 + c / c.sum() * 0.3
    return estimate_key(prof)


def local_keys(segments: list[dict], downbeats: list[float], window_bars: int = 8, hop_bars: int = 4) -> list[dict]:
    """Sliding-window key estimates, merged into regions."""
    if len(downbeats) < 2:
        return []
    regions: list[dict] = []
    for i in range(0, max(1, len(downbeats) - 1), hop_bars):
        a = downbeats[i]
        j = min(i + window_bars, len(downbeats) - 1)
        b = downbeats[j]
        prof = chord_pc_profile(segments, a, b)
        if prof.sum() == 0:
            continue
        k = estimate_key(prof)
        seg_end = downbeats[min(i + hop_bars, len(downbeats) - 1)]
        if regions and regions[-1]["name"] == k["name"]:
            regions[-1]["end"] = seg_end
        else:
            regions.append({"start": a, "end": seg_end, "name": k["name"], "root": k["root"], "mode": k["mode"]})
    if regions:
        regions[-1]["end"] = downbeats[-1]
    # only keep modulations that last >= 16 bars; shorter excursions are borrowed chords, not new keys
    bar = (downbeats[-1] - downbeats[0]) / max(1, len(downbeats) - 1)
    glob = estimate_key(chord_pc_profile(segments))
    kept = [r for r in regions if r["end"] - r["start"] >= 16 * bar]
    if not kept:
        return [{"start": downbeats[0], "end": downbeats[-1], "name": glob["name"], "root": glob["root"], "mode": glob["mode"]}]
    merged: list[dict] = []
    for r in kept:
        if merged and merged[-1]["name"] == r["name"]:
            merged[-1]["end"] = r["end"]
        else:
            merged.append(dict(r))
    merged[0]["start"] = downbeats[0]
    for a, b in zip(merged[:-1], merged[1:]):
        a["end"] = b["start"]
    merged[-1]["end"] = downbeats[-1]
    return merged
