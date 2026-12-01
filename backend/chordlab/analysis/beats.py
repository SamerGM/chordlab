"""Beat, downbeat, meter and tempo detection (madmom DBN, librosa fallback)."""
from __future__ import annotations

import logging
from collections import Counter

import numpy as np

log = logging.getLogger(__name__)


def _madmom(path: str) -> tuple[list[float], list[int]]:
    from madmom.features.downbeats import DBNDownBeatTrackingProcessor, RNNDownBeatProcessor
    act = RNNDownBeatProcessor()(path)
    proc = DBNDownBeatTrackingProcessor(beats_per_bar=[3, 4], fps=100)
    res = proc(act)
    return [float(t) for t in res[:, 0]], [int(p) for p in res[:, 1]]


def _librosa(y: np.ndarray, sr: int) -> tuple[list[float], list[int]]:
    import librosa
    oenv = librosa.onset.onset_strength(y=y, sr=sr)
    _, frames = librosa.beat.beat_track(onset_envelope=oenv, sr=sr, units="frames")
    times = librosa.frames_to_time(frames, sr=sr).tolist()
    # choose the 4/4 downbeat phase with the strongest low-frequency onsets
    if not times:
        return [], []
    strength = oenv[np.clip(frames, 0, len(oenv) - 1)]
    best = max(range(4), key=lambda ph: strength[ph::4].mean() if len(strength[ph::4]) else 0)
    positions = [((i - best) % 4) + 1 for i in range(len(times))]
    return times, positions


def detect_beats(path: str, y: np.ndarray, sr: int) -> dict:
    engine = "madmom"
    try:
        beats, positions = _madmom(path)
    except Exception as e:  # noqa: BLE001
        log.warning("madmom unavailable (%s); falling back to librosa", e)
        engine = "librosa"
        beats, positions = _librosa(y, sr)
    if len(beats) < 4:
        return {"engine": engine, "beats": beats, "positions": positions, "downbeats": beats[:1],
                "beats_per_bar": 4, "time_signature": "4/4", "bpm": 0.0, "tempo_curve": []}
    bars = [p for i, p in enumerate(positions) if i + 1 < len(positions) and positions[i + 1] == 1]
    bpb = Counter(bars).most_common(1)[0][0] if bars else 4
    ibi = np.diff(beats)
    bpm = float(60.0 / np.median(ibi))
    # 6/8 heuristic: fast 3-feel -> compound meter
    ts = f"{bpb}/4"
    if bpb == 3 and bpm > 140:
        ts = "6/8"
    k = 8
    smooth = np.convolve(60.0 / ibi, np.ones(k) / k, mode="same")
    curve = [{"t": round(float(t), 3), "bpm": round(float(b), 1)} for t, b in zip(beats[1:], smooth)][::4]
    downbeats = [b for b, p in zip(beats, positions) if p == 1]
    return {"engine": engine, "beats": [round(b, 4) for b in beats], "positions": positions,
            "downbeats": [round(b, 4) for b in downbeats], "beats_per_bar": int(bpb),
            "time_signature": ts, "bpm": round(bpm, 1), "tempo_curve": curve}
