"""Guitar lead/rhythm split (with known notes) and video extraction."""
import subprocess
from pathlib import Path

import numpy as np

from chordlab.analysis import audio, guitar_split

SR = 44100


def _pluck(f, dur, amp, rng, decay=3.0):
    t = np.arange(int(dur * SR)) / SR
    env = np.minimum(1, t / 0.004) * np.exp(-t * decay)
    return amp * env * sum((0.65 ** k) * np.sin(2 * np.pi * f * (k + 1) * t + rng.uniform(0, 6)) for k in range(10))


def test_lead_notes_ignores_strums():
    strum = [{"start": 1.0 + k * 0.012, "end": 1.5, "pitch": p, "velocity": 0.7} for k, p in enumerate([40, 47, 52, 56, 59, 64])]
    solo = [{"start": 2.0, "end": 2.6, "pitch": 76, "velocity": 0.8}]
    above = [{"start": 3.0, "end": 3.5, "pitch": p, "velocity": 0.7} for p in (45, 52, 57)] + \
            [{"start": 3.0, "end": 3.6, "pitch": 69, "velocity": 0.9}]
    lead = guitar_split.lead_notes(strum + solo + above)
    assert [n["pitch"] for n in lead] == [76, 69]


def test_split_separates_lead_from_rhythm():
    rng = np.random.default_rng(1)
    mid = lambda m: 440 * 2 ** ((m - 69) / 12)  # noqa: E731
    n = int(8 * SR)
    rhythm, lead = np.zeros(n), np.zeros(n)
    notes = []
    for beat in range(16):
        s = beat * 0.5
        for k, p in enumerate([45, 52, 57, 61, 64]):
            x = _pluck(mid(p), 0.45, 0.05, rng)
            o = int((s + k * 0.01) * SR)
            rhythm[o:o + len(x)] += x[: n - o]
            notes.append({"start": s + k * 0.01, "end": s + 0.45, "pitch": p, "velocity": 0.6})
    for i, p in enumerate([76, 74, 73, 71, 69, 71, 73, 76]):
        s = 0.25 + i * 0.95
        x = _pluck(mid(p), 0.85, 0.12, rng, decay=1.8)
        o = int(s * SR)
        lead[o:o + len(x)] += x[: n - o]
        notes.append({"start": s, "end": s + 0.85, "pitch": p, "velocity": 0.9})
    mix = lead + rhythm
    est_lead, est_rhythm, info = guitar_split.split(mix[None, :], SR, notes)
    sdr = lambda ref, est: 10 * np.log10(np.sum(ref ** 2) / np.sum((ref - est) ** 2))  # noqa: E731
    assert info["lead_notes"] == 8
    assert sdr(lead, est_lead[0]) > sdr(lead, mix) + 6       # at least 6 dB better than no separation
    assert sdr(rhythm, est_rhythm[0]) > sdr(rhythm, mix) + 6
    assert np.allclose(est_lead[0] + est_rhythm[0], mix, atol=1e-6)  # the two stems sum back to the input


def test_extract_video(tmp_path: Path):
    src = tmp_path / "clip.mp4"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "testsrc=size=1280x720:rate=25", "-f", "lavfi",
                    "-i", "sine=f=440", "-t", "3", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", str(src)], check=True)
    dst = tmp_path / "video.mp4"
    assert audio.has_video(src) == "h264"
    assert audio.extract_video(src, dst)
    h = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=height",
                        "-of", "csv=p=0", str(dst)], capture_output=True, text=True).stdout.strip()
    assert h == "480"
    streams = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", str(dst)],
                             capture_output=True, text=True).stdout.split()
    assert streams == ["video"]  # silent: the app's own audio engine plays the sound
    mp3 = tmp_path / "a.mp3"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "sine=f=440", "-t", "1", str(mp3)], check=True)
    assert audio.has_video(mp3) is None and not audio.extract_video(mp3, tmp_path / "none.mp4")
