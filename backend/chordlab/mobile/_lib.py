"""The handful of librosa helpers Basic Pitch's note creation needs (librosa itself needs numba, unavailable on phones)."""
import numpy as np


def hz_to_midi(f):
    return 12 * (np.log2(np.asanyarray(f)) - np.log2(440.0)) + 69


def midi_to_hz(m):
    return 440.0 * (2.0 ** ((np.asanyarray(m) - 69.0) / 12.0))


def frames_to_time(frames, sr=22050, hop_length=512, n_fft=None):
    offset = int(n_fft // 2) if n_fft is not None else 0
    return (np.asanyarray(frames) * hop_length + offset) / float(sr)


def cqt_frequencies(n_bins, fmin, bins_per_octave=12, tuning=0.0):
    return fmin * 2.0 ** ((np.arange(n_bins) + tuning) / bins_per_octave)


class core:  # noqa: N801  (librosa.core.* aliases)
    frames_to_time = staticmethod(frames_to_time)
    cqt_frequencies = staticmethod(cqt_frequencies)
