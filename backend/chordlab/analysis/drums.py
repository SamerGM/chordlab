"""Drum transcription from the drum stem: per-band onset detection.

Kick, snare and hi-hat live in different frequency bands, so each band gets its own onset detector
(spectral flux in that band). A quiet hi-hat between loud kick/snare hits is still found, and hits that
sound together (kick + hat) are both kept. Output pitches are General MIDI drum numbers
(36 kick, 38 snare, 42 closed hi-hat, 46 open hi-hat, 49 crash), used directly by notation and playback.
"""
from __future__ import annotations

import numpy as np

BANDS = {36: (30, 150), 38: (150, 2500), 42: (5000, 16000)}
THRESH = {36: 0.25, 38: 0.25, 42: 0.18}


def _band_onsets(flux: np.ndarray, rel: float, wait: int) -> np.ndarray:
    import librosa
    if flux.max() <= 0:
        return np.array([], dtype=int)
    f = flux / flux.max()
    return librosa.util.peak_pick(f, pre_max=3, post_max=3, pre_avg=10, post_avg=10, delta=rel, wait=wait)


def transcribe(path: str, sr: int = 44100) -> list[dict]:
    import librosa
    y, sr = librosa.load(path, sr=sr, mono=True)
    if not len(y) or float(np.max(np.abs(y))) < 1e-4:
        return []
    hop = 256
    S = np.abs(librosa.stft(y, n_fft=2048, hop_length=hop))
    freqs = librosa.fft_frequencies(sr=sr, n_fft=2048)
    notes = []
    min_gap = int(0.07 * sr / hop)
    # band levels relative to each band's own loud hits, for kick/snare disambiguation
    lvl = {}
    for pitch, (lo, hi) in BANDS.items():
        e = S[(freqs >= lo) & (freqs < hi)].sum(axis=0)
        lvl[pitch] = e / (np.percentile(e, 98) + 1e-9)
    flat = librosa.feature.spectral_flatness(S=S)[0]
    latency = 0.45 * 2048 / sr  # centred STFT frames rise before the true onset
    for pitch, (lo, hi) in BANDS.items():
        band = S[(freqs >= lo) & (freqs < hi)]
        env = np.log1p(100 * band).sum(axis=0)
        flux = np.maximum(0.0, np.diff(env, prepend=0.0))
        peaks = _band_onsets(flux, THRESH[pitch], min_gap)
        win = lambda a, p: float(a[p:p + 4].max())  # noqa: E731  level just after the onset
        if pitch == 36:
            # kick = low band dominates; a snare's low-end leak is weaker than its mid band
            peaks = np.array([p for p in peaks if win(lvl[36], p) > 0.8 * win(lvl[38], p) and win(flat, p) < 0.3], dtype=int)
        elif pitch == 38:
            # snare = broadband noise in the mid band, not just the kick's overtones
            peaks = np.array([p for p in peaks if win(lvl[38], p) > 0.8 * win(lvl[36], p) or win(flat, p) > 0.08], dtype=int)
        for p in peaks:
            out_pitch = pitch
            if pitch == 42:
                tail = band[:, p + 4:p + 40].sum(axis=0)
                head = band[:, p:p + 3].sum() / 3 + 1e-9
                if len(tail) and tail.mean() / head > 0.5:
                    out_pitch = 46  # long high-frequency ring = open hi-hat / cymbal
            t = max(0.0, float(p * hop / sr) + latency)
            notes.append({"start": round(t, 4), "end": round(t + 0.1, 4), "pitch": out_pitch,
                          "velocity": round(float(min(1.0, flux[p] / (flux.max() + 1e-9) + 0.3)), 3)})
    # a snare's bright noise also excites the hi-hat band: drop hat hits that coincide with a snare
    snares = [n["start"] for n in notes if n["pitch"] == 38]
    notes = [n for n in notes if n["pitch"] not in (42, 46) or not any(abs(n["start"] - t) < 0.035 for t in snares)
             or n["pitch"] == 42 and n["velocity"] > 0.9]
    notes.sort(key=lambda n: (n["start"], n["pitch"]))
    return notes
