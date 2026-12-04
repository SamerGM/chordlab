"""Chord recognition with the BTC transformer (large vocabulary, 170 classes) + beat-level Viterbi."""
from __future__ import annotations

import threading
from pathlib import Path

import numpy as np

HERE = Path(__file__).parent / "btc"
ROOTS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
QUALS = ["min", "maj", "dim", "aug", "min6", "maj6", "min7", "minmaj7", "maj7", "7", "dim7", "hdim7", "sus2", "sus4"]
LABELS = [f"{ROOTS[i // 14]}:{QUALS[i % 14]}" for i in range(168)] + ["X", "N"]
N_IDX, X_IDX = 169, 168

_lock = threading.Lock()
_model = None


def _load():
    global _model
    with _lock:
        if _model is None:
            import torch
            from .btc.btc_model import BTC_model
            from .btc.hparams import HParams
            cfg = HParams.load(str(HERE / "run_config.yaml"))
            cfg.feature["large_voca"] = True
            cfg.model["num_chords"] = 170
            cfg.model["probs_out"] = True
            ckpt = torch.load(str(HERE / "weights" / "btc_model_large_voca.pt"), map_location="cpu", weights_only=False)
            m = BTC_model(config=cfg.model)
            m.load_state_dict(ckpt["model"])
            m.eval()
            _model = (m, cfg, ckpt["mean"], ckpt["std"])
    return _model


def available() -> bool:
    return (HERE / "weights" / "btc_model_large_voca.pt").exists()


def frame_probabilities(y: np.ndarray, sr: int, tuning: float = 0.0) -> tuple[np.ndarray, float]:
    """Return (T x 170 probability matrix, seconds per frame). ``y`` must be 22050 Hz mono."""
    import librosa
    import torch
    model, cfg, mean, std = _load()
    assert sr == cfg.mp3["song_hz"]
    hop = cfg.feature["hop_length"]
    chunk = int(sr * cfg.mp3["inst_len"])
    feats = []
    for start in range(0, len(y), chunk):
        seg = y[start:start + chunk]
        if len(seg) < hop:
            break
        c = librosa.cqt(seg, sr=sr, n_bins=cfg.feature["n_bins"], bins_per_octave=cfg.feature["bins_per_octave"],
                        hop_length=hop, tuning=tuning)
        feats.append(c)
    feature = np.log(np.abs(np.concatenate(feats, axis=1)) + 1e-6).T
    feature = (feature - mean) / std
    n_t = cfg.model["timestep"]
    pad = (n_t - feature.shape[0] % n_t) % n_t
    total = feature.shape[0]
    feature = np.pad(feature, ((0, pad), (0, 0)))
    x = torch.tensor(feature, dtype=torch.float32).unsqueeze(0)
    out = []
    with torch.no_grad():
        for t in range(feature.shape[0] // n_t):
            h, _ = model.self_attn_layers(x[:, n_t * t:n_t * (t + 1), :])
            logits = model.output_layer(h)
            out.append(torch.softmax(logits, -1).squeeze(0).numpy())
    probs = np.concatenate(out, axis=0)[:total]
    return probs, hop / sr


_MAJ_SCALE = [(0, "maj"), (2, "min"), (4, "min"), (5, "maj"), (7, "maj"), (9, "min"), (11, "dim")]
_MIN_SCALE = [(0, "min"), (2, "dim"), (3, "maj"), (5, "min"), (7, "min"), (7, "maj"), (8, "maj"), (10, "maj"), (11, "dim")]
_FAMILY = {"min": "min", "min6": "min", "min7": "min", "minmaj7": "min", "maj": "maj", "maj6": "maj", "maj7": "maj",
           "7": "maj", "sus2": "maj", "sus4": "maj", "dim": "dim", "dim7": "dim", "hdim7": "dim", "aug": "aug"}


def key_prior(probs: np.ndarray, key_root: int, mode: str, weight: float = 0.35) -> np.ndarray:
    """Gently favour chords that belong to the song's key (diatonic roots with the matching quality family).

    Out-of-key chords keep their full probability, so a clearly played borrowed chord still wins; only close
    calls between an in-key and an out-of-key reading tip towards the key.
    """
    scale = _MAJ_SCALE if mode == "major" else _MIN_SCALE
    ok = {((key_root + iv) % 12, fam) for iv, fam in scale}
    boost = np.ones(probs.shape[1], dtype=np.float32)
    for i in range(168):
        r, q = i // 14, QUALS[i % 14]
        if (r, _FAMILY.get(q, "")) in ok:
            boost[i] = 1.0 + weight
    p = probs * boost
    return p / p.sum(1, keepdims=True)


def _to_label(idx: int) -> str:
    if idx in (N_IDX, X_IDX):
        return "N"
    lab = LABELS[idx]
    return lab


def decode_frames(probs: np.ndarray, spf: float, min_dur: float = 0.25) -> list[dict]:
    """Frame-level segments (used when no beat grid exists)."""
    idx = probs.argmax(1)
    segs: list[dict] = []
    for i, k in enumerate(idx):
        t = i * spf
        if segs and segs[-1]["_idx"] == k:
            segs[-1]["end"] = t + spf
        else:
            segs.append({"start": t, "end": t + spf, "_idx": int(k)})
    segs = [s for s in segs if s["end"] - s["start"] >= min_dur] or segs
    return [{"start": round(s["start"], 3), "end": round(s["end"], 3), "label": _to_label(s["_idx"])} for s in segs]


def decode_beats(probs: np.ndarray, spf: float, beats: list[float], duration: float,
                 switch_penalty: float = 2.2, top_n: int = 4) -> list[dict]:
    """Beat-synchronous Viterbi decoding.

    Each beat interval gets the mean log-probability of its frames; a constant penalty for changing
    chord suppresses one-beat flicker. Returns merged segments with top-N candidates and confidence.
    """
    times = [0.0] + [b for b in beats if 0 < b < duration] + [duration]
    times = sorted(set(round(t, 4) for t in times))
    n_states = probs.shape[1]
    logp = np.log(probs + 1e-9)
    beat_lp = []
    beat_p = []
    for a, b in zip(times[:-1], times[1:]):
        fa, fb = int(a / spf), max(int(a / spf) + 1, int(b / spf))
        fb = min(fb, len(probs))
        fa = min(fa, fb - 1)
        beat_lp.append(logp[fa:fb].mean(0))
        beat_p.append(probs[fa:fb].mean(0))
    beat_lp = np.array(beat_lp)
    beat_p = np.array(beat_p)
    # merge X into N for decoding
    T = len(beat_lp)
    score = beat_lp[0].copy()
    back = np.zeros((T, n_states), dtype=np.int32)
    for t in range(1, T):
        best_prev = score.argmax()
        stay = score
        switch = score[best_prev] - switch_penalty
        choose_switch = switch > stay
        back[t] = np.where(choose_switch, best_prev, np.arange(n_states))
        score = np.maximum(stay, switch) + beat_lp[t]
    path = np.zeros(T, dtype=np.int32)
    path[-1] = score.argmax()
    for t in range(T - 1, 0, -1):
        path[t - 1] = back[t, path[t]]
    segs: list[dict] = []
    for t, k in enumerate(path):
        a, b = times[t], times[t + 1]
        if segs and segs[-1]["_idx"] == k:
            segs[-1]["end"] = b
            segs[-1]["_p"] += beat_p[t] * (b - a)
        else:
            segs.append({"start": a, "end": b, "_idx": int(k), "_p": beat_p[t] * (b - a)})
    out = []
    for s in segs:
        p = s["_p"] / max(1e-6, s["end"] - s["start"])
        order = np.argsort(-p)
        cands = []
        for j in order:
            lab = _to_label(int(j))
            if lab not in [c["label"] for c in cands]:
                cands.append({"label": lab, "p": round(float(p[j]), 3)})
            if len(cands) >= top_n:
                break
        out.append({"start": round(s["start"], 3), "end": round(s["end"], 3), "label": _to_label(s["_idx"]),
                    "confidence": round(float(p[s["_idx"]]), 3), "candidates": cands})
    return out
