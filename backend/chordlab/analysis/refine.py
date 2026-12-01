"""Note-level chord refinement: extensions (9/11/13/alterations), slash bass, voicing & position.

BTC gives a reliable root + seventh-level quality. Basic Pitch notes inside each segment add what BTC's
vocabulary cannot express: tensions, the actual bass note, and the concrete voicing being played.
"""
from __future__ import annotations

import numpy as np

from ..theory.chords import Chord
from ..theory.shapes import shapes_for

# (base quality, frozenset of added tensions as intervals from root) -> extended quality
_EXTEND = {
    ("maj", frozenset({2})): "add9", ("maj", frozenset({5})): "add11", ("maj6", frozenset({2})): "69",
    ("maj", frozenset({2, 9})): "69", ("min", frozenset({2})): "madd9", ("min6", frozenset({2})): "m69",
    ("7", frozenset({2})): "9", ("7", frozenset({2, 9})): "13", ("7", frozenset({9})): "13",
    ("7", frozenset({2, 5})): "11", ("7", frozenset({1})): "7b9", ("7", frozenset({3})): "7#9",
    ("7", frozenset({6})): "7#11", ("7", frozenset({8})): "7b13",
    ("maj7", frozenset({2})): "maj9", ("maj7", frozenset({2, 9})): "maj13", ("maj7", frozenset({6})): "maj7#11",
    ("min7", frozenset({2})): "min9", ("min7", frozenset({2, 5})): "min11", ("min7", frozenset({5})): "min11",
    ("min7", frozenset({2, 9})): "min13", ("sus4", frozenset({10})): "7sus4", ("7sus4", frozenset({2})): "9sus4",
}
_TENSIONS = (1, 2, 3, 5, 6, 8, 9, 10)


def _segment_profile(notes: list[dict], a: float, b: float) -> tuple[np.ndarray, list[dict]]:
    prof = np.zeros(12)
    inside = []
    for n in notes:
        if n["end"] <= a or n["start"] >= b:
            continue
        ov = min(n["end"], b) - max(n["start"], a)
        if ov <= 0.03:
            continue
        # ignore notes ringing over from the previous chord unless they fill most of this one
        if n["start"] < a - 0.05 and ov < 0.6 * (b - a):
            continue
        prof[n["pitch"] % 12] += ov * n["velocity"]
        inside.append(n)
    return prof, inside


def _bass_note(inside: list[dict], a: float, b: float, bass_notes: list[dict] | None) -> int | None:
    src = bass_notes if bass_notes else [n for n in inside if n["pitch"] < 60]
    if bass_notes:
        src = [n for n in bass_notes if n["end"] > a and n["start"] < b]
    if not src:
        return None
    weight: dict[int, float] = {}
    for n in src:
        ov = min(n["end"], b) - max(n["start"], a)
        # lower notes and longer notes dominate
        weight[n["pitch"] % 12] = weight.get(n["pitch"] % 12, 0.0) + ov * (1.0 + (60 - min(n["pitch"], 60)) / 24)
    pc, w = max(weight.items(), key=lambda kv: kv[1])
    if w < 0.5 * (b - a):
        return None
    return pc


def refine_segment(seg: dict, notes: list[dict], bass_notes: list[dict] | None = None,
                   tension_ratio: float = 0.55) -> dict:
    ch = Chord.parse(seg["label"])
    out = dict(seg)
    out["btc_label"] = seg["label"]
    if ch.is_none:
        return out
    a, b = seg["start"], seg["end"]
    prof, inside = _segment_profile(notes, a, b)
    if prof.sum() > 0:
        tones = [(ch.root + i) % 12 for i in ch.intervals]
        tone_level = np.median([prof[t] for t in tones]) if tones else 0
        added = set()
        for iv in _TENSIONS:
            pc = (ch.root + iv) % 12
            if pc in tones:
                continue
            need = tension_ratio * (1.5 if iv == 5 else 1.0)  # 4ths are usually melody/suspensions
            if tone_level > 0 and prof[pc] >= need * tone_level and prof[pc] > 0.2 * (b - a):
                added.add(iv)
        # try the largest matching extension first
        if added:
            best = None
            for k in sorted(_EXTEND, key=lambda kk: -len(kk[1])):
                if k[0] == ch.quality and k[1] <= added:
                    best = _EXTEND[k]
                    break
            if best:
                ch = ch.with_quality(best)
        bass = _bass_note(inside, a, b, bass_notes)
        if bass is not None and bass != ch.root:
            # accept chord tones and stepwise passing bass notes; reject noise
            if bass in ch.pitch_classes or (bass - ch.root) % 12 in (2, 5, 9, 10, 11):
                ch = Chord(ch.root, ch.quality, bass, ch.flats)
    out["label"] = ch.label()
    out["notes_used"] = len(inside)
    return out


def match_voicing(seg: dict, notes: list[dict], instrument: str = "guitar", tuning: str = "standard") -> dict | None:
    """Pick the generated shape whose exact pitches best match the transcribed notes."""
    ch = Chord.parse(seg["label"])
    if ch.is_none:
        return None
    _, inside = _segment_profile(notes, seg["start"], seg["end"])
    played = {n["pitch"] for n in inside if 40 <= n["pitch"] <= 88}
    if len(played) < 2:
        return None
    best, best_score = None, -1.0
    for shape in shapes_for(ch.label(), instrument, tuning, 0, limit=40):
        sp = {n for n in shape["notes"] if n is not None}
        inter = len(sp & played)
        score = inter / len(sp | played) - shape["difficulty"] * 0.004
        if score > best_score:
            best, best_score = shape, score
    if best is None or best_score < 0.2:
        return None
    return {"frets": best["frets"], "base_fret": best["base_fret"], "match": round(best_score, 3),
            "position": min([f for f in best["frets"] if f] or [0])}


def refine_all(segments: list[dict], notes: list[dict], bass_notes: list[dict] | None = None,
               instrument: str = "guitar") -> list[dict]:
    refined = [refine_segment(s, notes, bass_notes) for s in segments]
    # merge consecutive identical results
    merged: list[dict] = []
    for s in refined:
        if merged and merged[-1]["label"] == s["label"]:
            merged[-1]["end"] = s["end"]
            continue
        merged.append(s)
    if instrument in ("guitar", "ukulele", "mandolin", "banjo"):
        for s in merged:
            v = match_voicing(s, notes, instrument)
            if v:
                s["voicing"] = v
    return merged
