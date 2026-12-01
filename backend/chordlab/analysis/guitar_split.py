"""Lead vs rhythm guitar split (pitch-informed harmonic masking).

There is no open-source model for this split, so it is done with signal processing:
1. Transcribe the guitar stem (Basic Pitch).
2. Find the lead line: notes played on their own (not part of a strummed chord) or clearly above
   the chord voicing at the same moment.
3. Build a soft STFT mask around every harmonic of each lead note while it sounds.
   lead = mask * guitar, rhythm = (1 - mask) * guitar  (the two always sum back to the original).

Works best on single-note lines over strummed or picked chords. Where lead and rhythm play the
same pitch at the same time they cannot be told apart and that energy stays in "rhythm".
"""
from __future__ import annotations

import numpy as np

N_FFT = 4096
HOP = 1024


def lead_notes(notes: list[dict], chord_window: float = 0.045, min_pitch: int = 50) -> list[dict]:
    """Pick the notes that form the lead line."""
    notes = sorted(notes, key=lambda n: (n["start"], n["pitch"]))
    lead: list[dict] = []
    for n in notes:
        if n["pitch"] < min_pitch:
            continue
        # notes starting together with this one (a strum or chord stab)
        group = [m for m in notes if abs(m["start"] - n["start"]) <= chord_window]
        if len(group) == 1:
            lead.append(n)
            continue
        # the top note of a chord counts as lead when it sits well above the voicing, or a little above it
        # but louder / longer than the chord tones (a melody note landing on a strum)
        others = [m for m in group if m is not n]
        if n["pitch"] != max(m["pitch"] for m in group):
            continue
        gap = n["pitch"] - max(m["pitch"] for m in others)
        med_vel = float(np.median([m["velocity"] for m in others]))
        med_dur = float(np.median([m["end"] - m["start"] for m in others]))
        stands_out = n["velocity"] >= 1.2 * med_vel or (n["end"] - n["start"]) >= 1.5 * med_dur
        if gap >= 7 or (gap >= 3 and stands_out):
            lead.append(n)
    # drop very short blips (fret noise, transcription artefacts)
    return [n for n in lead if n["end"] - n["start"] >= 0.06]


def harmonic_mask(n_bins: int, n_frames: int, sr: int, notes: list[dict], width_cents: float = 35.0,
                  max_harm: int = 40, release: float = 0.08) -> np.ndarray:
    mask = np.zeros((n_bins, n_frames), dtype=np.float32)
    bin_hz = sr / N_FFT
    freqs = np.arange(n_bins) * bin_hz
    for n in notes:
        f0 = 440.0 * 2 ** ((n["pitch"] - 69) / 12)
        a = max(0, int(n["start"] * sr / HOP) - 1)
        b = min(n_frames, int((n["end"] + release) * sr / HOP) + 1)
        if b <= a:
            continue
        col = np.zeros(n_bins, dtype=np.float32)
        for h in range(1, max_harm + 1):
            f = f0 * h
            if f >= sr / 2 - bin_hz:
                break
            sigma = max(bin_hz * 0.8, f * (2 ** (width_cents / 1200) - 1))
            col = np.maximum(col, np.exp(-0.5 * ((freqs - f) / sigma) ** 2))
        mask[:, a:b] = np.maximum(mask[:, a:b], col[:, None])
    return mask


def split(audio: np.ndarray, sr: int, notes: list[dict]) -> tuple[np.ndarray, np.ndarray, dict]:
    """audio: (channels, samples). Returns (lead, rhythm, info)."""
    import librosa
    lead_n = lead_notes(notes)
    if audio.ndim == 1:
        audio = audio[None, :]
    lead = np.zeros_like(audio)
    for ch in range(audio.shape[0]):
        X = librosa.stft(audio[ch], n_fft=N_FFT, hop_length=HOP)
        m = harmonic_mask(X.shape[0], X.shape[1], sr, lead_n)
        lead[ch] = librosa.istft(X * m, hop_length=HOP, length=audio.shape[1])
    rhythm = audio - lead
    return lead, rhythm, {"lead_notes": len(lead_n), "all_notes": len(notes)}


def split_file(guitar_path: str, out_lead: str, out_rhythm: str, notes: list[dict]) -> dict:
    import soundfile as sf
    import librosa
    y, sr = librosa.load(guitar_path, sr=44100, mono=False)
    lead, rhythm, info = split(y, sr, notes)
    sf.write(out_lead, lead.T, sr)
    sf.write(out_rhythm, rhythm.T, sr)
    return info
