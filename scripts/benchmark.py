"""Measure chord-recognition accuracy against reference .lab files with mir_eval.

Usage:
  python scripts/benchmark.py song1.mp3 song1.lab [song2.wav song2.lab ...]
  python scripts/benchmark.py --dir refs/      # pairs <name>.<audio ext> + <name>.lab

Reference .lab format (one chord per line, Harte/mir_eval syntax):
  0.000 2.400 C:maj
  2.400 4.800 A:min7/b7

Reports the standard MIREX metrics for: BTC raw, BTC + beat Viterbi, and the full ChordLab
pipeline (beat Viterbi + note-level refinement), so every stage's contribution is visible.
"""
from __future__ import annotations

import argparse
import sys
import tempfile
from pathlib import Path

import mir_eval
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from chordlab.analysis import audio, beats, chords_btc, notes, refine  # noqa: E402
from chordlab.theory.chords import Chord  # noqa: E402

AUDIO_EXT = {".mp3", ".wav", ".flac", ".m4a", ".ogg"}
METRICS = ["root", "majmin", "thirds", "triads", "sevenths", "tetrads", "mirex"]


def to_lab(segs: list[dict]) -> tuple[np.ndarray, list[str]]:
    iv = np.array([[s["start"], s["end"]] for s in segs])
    labs = [Chord.parse(s["label"]).mir_eval_label() for s in segs]
    return iv, labs


def score(ref_lab: Path, segs: list[dict]) -> dict:
    ref_iv, ref_l = mir_eval.io.load_labeled_intervals(str(ref_lab))
    est_iv, est_l = to_lab(segs)
    est_iv, est_l = mir_eval.util.adjust_intervals(est_iv, est_l, ref_iv.min(), ref_iv.max(),
                                                   mir_eval.chord.NO_CHORD, mir_eval.chord.NO_CHORD)
    iv, r, e = mir_eval.util.merge_labeled_intervals(ref_iv, ref_l, est_iv, est_l)
    dur = mir_eval.util.intervals_to_durations(iv)
    out = {}
    for m in METRICS:
        comp = getattr(mir_eval.chord, m)(r, e)
        out[m] = float(mir_eval.chord.weighted_accuracy(comp, dur))
    return out


def analyse(path: Path) -> dict[str, list[dict]]:
    with tempfile.TemporaryDirectory() as td:
        info = audio.decode(path, Path(td))
        y, sr = audio.load_mono(Path(info["analysis"]))
        tun = audio.estimate_tuning(y, sr)
        b = beats.detect_beats(info["analysis"], y, sr)
        probs, spf = chords_btc.frame_probabilities(y, sr, tun)
        raw = chords_btc.decode_frames(probs, spf)
        beat = chords_btc.decode_beats(probs, spf, b["beats"], info["duration"]) if b["beats"] else raw
        n = notes.transcribe(info["analysis"])["notes"]
        full = refine.refine_all(beat, n)
    return {"btc_frames": raw, "btc_beats": beat, "chordlab_full": full}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("files", nargs="*")
    ap.add_argument("--dir")
    args = ap.parse_args()
    pairs: list[tuple[Path, Path]] = []
    if args.dir:
        for lab in sorted(Path(args.dir).glob("*.lab")):
            a = next((lab.with_suffix(e) for e in AUDIO_EXT if lab.with_suffix(e).exists()), None)
            if a:
                pairs.append((a, lab))
    it = iter(args.files)
    pairs += [(Path(a), Path(l)) for a, l in zip(it, it)]
    if not pairs:
        ap.error("no audio/.lab pairs given")
    totals: dict[str, dict[str, list[float]]] = {}
    for a, lab in pairs:
        print(f"\n== {a.name}")
        res = analyse(a)
        for variant, segs in res.items():
            s = score(lab, segs)
            totals.setdefault(variant, {m: [] for m in METRICS})
            for m in METRICS:
                totals[variant][m].append(s[m])
            print(f"  {variant:14s} " + "  ".join(f"{m}={s[m]:.3f}" for m in METRICS))
    print("\n== mean over", len(pairs), "file(s)")
    for variant, d in totals.items():
        print(f"  {variant:14s} " + "  ".join(f"{m}={np.mean(v):.3f}" for m, v in d.items()))


if __name__ == "__main__":
    main()
