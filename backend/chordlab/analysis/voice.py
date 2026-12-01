"""Singing -> melody, key/scale and a chord progression (automatic harmonisation).

Used for recordings made in the app's Sing page: the user sings over a click at a known tempo, so the
bar grid is known exactly. Chords are chosen per bar (or half bar) with a Viterbi pass that rewards chords
containing the sung notes (strong beats count more) and common progressions (I-IV-V-vi, ii-V-I, ...).
"""
from __future__ import annotations

import numpy as np

from ..theory.chords import Chord
from ..theory.key import estimate_key

MAJOR_DEGREES = [(0, "maj"), (2, "min"), (4, "min"), (5, "maj"), (7, "maj"), (9, "min"), (11, "dim"), (7, "7")]
MINOR_DEGREES = [(0, "min"), (2, "dim"), (3, "maj"), (5, "min"), (7, "maj"), (8, "maj"), (10, "maj"), (7, "7")]
# preferred moves between scale degrees (semitones from tonic) -> bonus
GOOD_MOVES = {(0, 5), (0, 7), (0, 9), (5, 7), (5, 0), (7, 0), (7, 9), (9, 5), (9, 2), (2, 7), (4, 9), (3, 8), (8, 10), (10, 0), (10, 3)}


def melody(notes: list[dict]) -> list[dict]:
    """Monophonic line from a polyphonic transcription (highest note per moment, sung range only)."""
    sung = sorted([n for n in notes if 45 <= n["pitch"] <= 84], key=lambda n: (n["start"], -n["pitch"]))
    out: list[dict] = []
    for n in sung:
        if out and n["start"] < out[-1]["end"] - 0.03:
            if n["pitch"] > out[-1]["pitch"] and n["end"] - n["start"] > 0.12:
                out[-1]["end"] = n["start"]
            else:
                continue
        out.append(dict(n))
    return [n for n in out if n["end"] - n["start"] >= 0.07]


def key_of(mel: list[dict]) -> dict:
    prof = np.zeros(12)
    for n in mel:
        prof[n["pitch"] % 12] += n["end"] - n["start"]
    return estimate_key(prof)


def grid(bpm: float, beats_per_bar: int, start: float, duration: float) -> tuple[list[float], list[int]]:
    spb = 60.0 / bpm
    beats, pos = [], []
    t, i = start, 0
    while t < duration + spb:
        beats.append(round(t, 4))
        pos.append(i % beats_per_bar + 1)
        t += spb
        i += 1
    return beats, pos


def harmonize(mel: list[dict], key: dict, beats: list[float], positions: list[int], per_bar: int = 1) -> list[dict]:
    """Choose chords for each bar (per_bar=1) or half bar (per_bar=2)."""
    bpb = max(positions) if positions else 4
    downs = [b for b, p in zip(beats, positions) if p == 1]
    step = max(1, bpb // per_bar)
    bounds = []
    for i, b in enumerate(beats):
        if (positions[i] - 1) % step == 0:
            bounds.append(b)
    segs = list(zip(bounds[:-1], bounds[1:]))
    if not segs:
        return []
    root, mode = key["root"], key["mode"]
    degrees = MAJOR_DEGREES if mode == "major" else MINOR_DEGREES
    cands = [(d, q, Chord((root + d) % 12, q)) for d, q in degrees]
    spb = (beats[1] - beats[0]) if len(beats) > 1 else 0.5
    T, K = len(segs), len(cands)
    score = np.zeros((T, K))
    for t, (a, b) in enumerate(segs):
        for k, (_, _, ch) in enumerate(cands):
            tones = set(ch.pitch_classes)
            s = 0.0
            for n in mel:
                ov = min(n["end"], b) - max(n["start"], a)
                if ov <= 0:
                    continue
                strong = 1.6 if abs(((n["start"] - a) / spb) % 2) < 0.15 else 1.0  # on beats 1 / 3
                pc = n["pitch"] % 12
                if pc == ch.root:
                    s += 1.25 * ov * strong
                elif pc in tones:
                    s += 1.0 * ov * strong
                else:
                    s -= 0.55 * ov * strong
            if ch.quality == "dim":
                s -= 0.4
            if ch.quality == "7":
                s -= 0.15
            score[t, k] = s
    # Viterbi
    def trans(i: int, j: int) -> float:
        di, dj = cands[i][0], cands[j][0]
        if i == j:
            return 0.35
        return 0.45 if (di, dj) in GOOD_MOVES else (0.6 if cands[i][1] == "7" and dj == 0 else -0.1)
    dp = score[0].copy()
    dp[[k for k, c in enumerate(cands) if c[0] == 0 and c[1] in ("maj", "min")]] += 0.8  # start on the tonic
    back = np.zeros((T, K), dtype=int)
    for t in range(1, T):
        new = np.empty(K)
        for j in range(K):
            vals = [dp[i] + trans(i, j) for i in range(K)]
            back[t, j] = int(np.argmax(vals))
            new[j] = vals[back[t, j]] + score[t, j]
        dp = new
    dp[[k for k, c in enumerate(cands) if c[0] == 0 and c[1] in ("maj", "min")]] += 0.6  # end on the tonic
    path = [int(np.argmax(dp))]
    for t in range(T - 1, 0, -1):
        path.append(int(back[t, path[-1]]))
    path.reverse()
    out: list[dict] = []
    for (a, b), k in zip(segs, path):
        lab = cands[k][2].label()
        if out and out[-1]["label"] == lab:
            out[-1]["end"] = round(b, 3)
        else:
            out.append({"start": round(a, 3), "end": round(b, 3), "label": lab, "confidence": 1.0})
    if downs and out and out[0]["start"] > 0:
        out.insert(0, {"start": 0.0, "end": out[0]["start"], "label": "N", "confidence": 1.0})
    return out
