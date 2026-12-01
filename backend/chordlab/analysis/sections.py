"""Song-structure detection: bar-level self-similarity (chroma + chords) -> segments -> labels."""
from __future__ import annotations

import numpy as np
from scipy.signal import find_peaks

from ..theory.simplify import simplify_label


def _label_at(segments: list[dict], t: float) -> str:
    for s in segments:
        if s["start"] <= t < s["end"]:
            return s["label"]
    return "N"


def bar_features(beats: list[float], positions: list[int], chroma_beats: np.ndarray, segments: list[dict],
                 rms_beats: list[float]):
    bars: list[dict] = []
    cur: list[int] = []
    for i, p in enumerate(positions):
        if p == 1 and cur:
            bars.append({"beats": cur})
            cur = []
        cur.append(i)
    if cur:
        bars.append({"beats": cur})
    feats = []
    for bar in bars:
        idx = [i for i in bar["beats"] if i < chroma_beats.shape[1]]
        c = chroma_beats[:, idx].mean(1) if idx else np.zeros(12)
        n = np.linalg.norm(c)
        bar["chroma"] = c / n if n else c
        # compare structure on simplified harmony so maj7 vs maj9 noise doesn't break repetition
        bar["chords"] = [simplify_label(_label_at(segments, beats[i] + 0.02), "beginner") for i in bar["beats"]]
        bar["start"] = beats[bar["beats"][0]]
        bar["rms"] = float(np.mean([rms_beats[i] for i in bar["beats"] if i < len(rms_beats)] or [0]))
        feats.append(bar)
    return feats


def _similarity(bars: list[dict]) -> np.ndarray:
    n = len(bars)
    C = np.array([b["chroma"] for b in bars])
    S_ch = C @ C.T
    S_cd = np.zeros((n, n))
    for i in range(n):
        for j in range(i, n):
            a, b = bars[i]["chords"], bars[j]["chords"]
            m = min(len(a), len(b))
            v = sum(1 for k in range(m) if a[k] == b[k]) / max(1, max(len(a), len(b)))
            S_cd[i, j] = S_cd[j, i] = v
    return 0.5 * S_ch + 0.5 * S_cd


def _novelty(S: np.ndarray, k: int = 4) -> np.ndarray:
    n = len(S)
    kern = np.ones((2 * k, 2 * k))
    kern[:k, k:] = -1
    kern[k:, :k] = -1
    g = np.outer(np.hanning(2 * k), np.hanning(2 * k))
    kern *= g
    Sp = np.pad(S, k, mode="edge")
    return np.array([np.sum(Sp[i:i + 2 * k, i:i + 2 * k] * kern) for i in range(n)])


def _seg_sim(S: np.ndarray, a: tuple[int, int], b: tuple[int, int]) -> float:
    """Best diagonal similarity between two spans, allowing +-2 bars of misalignment."""
    n = len(S)
    la, lb = a[1] - a[0], b[1] - b[0]
    m = min(la, lb)
    if m == 0:
        return 0.0
    best = 0.0
    for off in range(-2, 3):
        vals = [S[a[0] + k, b[0] + k + off] for k in range(m) if 0 <= b[0] + k + off < n]
        if len(vals) >= max(2, m // 2):
            best = max(best, float(np.mean(vals)))
    ratio = m / max(la, lb)
    return best * (0.85 + 0.15 * ratio)


def detect_sections(beats: list[float], positions: list[int], chroma_beats: np.ndarray, segments: list[dict],
                    rms_beats: list[float], duration: float) -> list[dict]:
    if len(beats) < 8 or not positions:
        return [{"start": 0.0, "end": duration, "label": "Song", "group": "A"}]
    bars = bar_features(beats, positions, chroma_beats, segments, rms_beats)
    n = len(bars)
    if n < 8:
        return [{"start": 0.0, "end": duration, "label": "Song", "group": "A"}]
    S = _similarity(bars)
    nov = _novelty(S, k=4)
    nov = (nov - nov.min()) / (np.ptp(nov) or 1)
    peaks, _ = find_peaks(nov, distance=4, prominence=0.15)
    # snap boundaries to the 4-bar phrase grid when within one bar
    snapped = set()
    for p in peaks:
        q = int(round(p / 4) * 4)
        snapped.add(q if abs(q - p) <= 1 else int(p))
    bounds = sorted({0, n} | {b for b in snapped if 3 <= b <= n - 3})
    spans = [(a, b) for a, b in zip(bounds[:-1], bounds[1:]) if b > a]
    # cluster spans
    groups: list[int] = []
    reps: list[tuple[int, int]] = []
    for sp in spans:
        best, bi = 0.0, -1
        for gi, rep in enumerate(reps):
            v = _seg_sim(S, sp, rep)
            if v > best:
                best, bi = v, gi
        if best >= 0.62:
            groups.append(bi)
        else:
            reps.append(sp)
            groups.append(len(reps) - 1)
    # merge neighbouring spans that ended up in the same group
    merged_spans, merged_groups = [], []
    for sp, g in zip(spans, groups):
        if merged_groups and merged_groups[-1] == g:
            merged_spans[-1] = (merged_spans[-1][0], sp[1])
        else:
            merged_spans.append(sp)
            merged_groups.append(g)
    spans, groups = merged_spans, merged_groups
    # label groups
    energy = {}
    count = {}
    for sp, g in zip(spans, groups):
        e = np.mean([bars[i]["rms"] for i in range(sp[0], sp[1])])
        energy.setdefault(g, []).append(e)
        count[g] = count.get(g, 0) + 1
    repeated = [g for g in count if count[g] >= 2]
    names: dict[int, str] = {}
    if repeated:
        chorus = max(repeated, key=lambda g: count[g] * 0.5 + np.mean(energy[g]) / (max(np.mean(v) for v in energy.values()) or 1) * 2)
        names[chorus] = "Chorus"
        first_seen = []
        for g in groups:
            if g not in first_seen:
                first_seen.append(g)
        verse = next((g for g in first_seen if g in repeated and g != chorus), None)
        if verse is not None:
            names[verse] = "Verse"
        for g in repeated:
            if g in names:
                continue
            # a repeated group that always precedes the chorus is a pre-chorus
            nexts = [groups[i + 1] for i, x in enumerate(groups[:-1]) if x == g]
            names[g] = "Pre-Chorus" if nexts and all(x == chorus for x in nexts) else "Interlude"
    bridge_used = False
    out = []
    counters: dict[str, int] = {}
    for i, (sp, g) in enumerate(zip(spans, groups)):
        name = names.get(g)
        if name is None:
            if i == 0:
                name = "Intro"
            elif i == len(spans) - 1:
                name = "Outro"
            elif not bridge_used:
                name = "Bridge"
                bridge_used = True
            else:
                name = "Instrumental" if np.mean(energy[g]) < np.median([np.mean(v) for v in energy.values()]) else "Bridge"
        counters[name] = counters.get(name, 0) + 1
        start = bars[sp[0]]["start"] if sp[0] < n else duration
        end = bars[sp[1]]["start"] if sp[1] < n else duration
        if i == 0:
            start = 0.0
        out.append({"start": round(start, 3), "end": round(end, 3), "label": name, "group": chr(65 + g),
                    "bars": sp[1] - sp[0]})
    totals = {}
    for s in out:
        totals[s["label"]] = totals.get(s["label"], 0) + 1
    seen: dict[str, int] = {}
    for s in out:
        if totals[s["label"]] > 1 and s["label"] in ("Verse", "Chorus", "Pre-Chorus", "Interlude", "Bridge", "Instrumental"):
            seen[s["label"]] = seen.get(s["label"], 0) + 1
            s["name"] = f"{s['label']} {seen[s['label']]}"
        else:
            s["name"] = s["label"]
    return out
