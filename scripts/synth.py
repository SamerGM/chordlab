"""Render a chord progression to audio with additive synthesis (test fixture + benchmark demo).

Usage: python scripts/synth.py out.wav out.lab
"""
from __future__ import annotations

import sys

import numpy as np
import soundfile as sf

sys.path.insert(0, __import__("pathlib").Path(__file__).resolve().parents[1].joinpath("backend").as_posix())
from chordlab.theory.chords import Chord  # noqa: E402

PROGRESSION = ["C:maj", "A:min", "F:maj", "G:7", "C:maj/E", "D:min7", "G:sus4", "G:maj",
               "E:min", "A:min7", "D:7", "G:maj", "F:maj7", "E:7", "A:min", "C:maj"]
SR = 22050


def tone(freq: float, dur: float, amp: float) -> np.ndarray:
    t = np.arange(int(dur * SR)) / SR
    env = np.minimum(1, t / 0.01) * np.exp(-t * 1.6)
    sig = sum((0.6 ** k) * np.sin(2 * np.pi * freq * (k + 1) * t) for k in range(6))
    return amp * env * sig


def render(prog=PROGRESSION, bpm: float = 100, beats_per_chord: int = 4) -> tuple[np.ndarray, list[tuple[float, float, str]]]:
    spb = 60 / bpm
    dur = spb * beats_per_chord
    out = np.zeros(int(len(prog) * dur * SR) + SR)
    lab = []
    for i, label in enumerate(prog):
        c = Chord.parse(label)
        start = i * dur
        s = int(start * SR)
        for b in range(beats_per_chord):  # re-strike each beat
            bs = s + int(b * spb * SR)
            for k, iv in enumerate(c.intervals):
                f = 261.63 * 2 ** (((c.root + iv) % 12) / 12)
                seg = tone(f, spb, 0.12)
                out[bs:bs + len(seg)] += seg
            bass = 65.41 * 2 ** ((c.bass_pc or 0) / 12)
            seg = tone(bass, spb, 0.25 if b == 0 else 0.15)
            out[bs:bs + len(seg)] += seg
            # hi-hat click for the beat tracker
            n = np.random.default_rng(i * 10 + b).normal(0, 0.05, int(0.02 * SR))
            out[bs:bs + len(n)] += n * np.linspace(1, 0, len(n))
        lab.append((start, start + dur, c.mir_eval_label()))
    out /= np.abs(out).max() * 1.1
    return out, lab


if __name__ == "__main__":
    audio, lab = render()
    sf.write(sys.argv[1], audio, SR)
    with open(sys.argv[2], "w") as f:
        for a, b, l in lab:
            f.write(f"{a:.3f} {b:.3f} {l}\n")
