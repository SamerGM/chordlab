import numpy as np
import soundfile as sf

from chordlab.analysis import drums, voice


def _melody(pitches, spb=0.5, start=1.0):
    return [{"start": start + i * spb, "end": start + (i + 1) * spb - 0.02, "pitch": p, "velocity": 0.8} for i, p in enumerate(pitches)]


def test_key_and_harmonize_major_melody():
    # C major tune: bars outline C, F, G, C
    mel = _melody([60, 64, 67, 64, 65, 69, 72, 69, 67, 71, 74, 71, 72, 67, 64, 60])
    k = voice.key_of(mel)
    assert k["name"] == "C major"
    beats, pos = voice.grid(120, 4, 1.0, 9.0)
    chords = [c["label"] for c in voice.harmonize(mel, k, beats, pos) if c["label"] != "N"]
    assert chords[:4] == ["C:maj", "F:maj", "G:maj", "C:maj"]


def test_melody_keeps_top_line():
    notes = [{"start": 0, "end": 1, "pitch": 48, "velocity": .5}, {"start": 0, "end": 1, "pitch": 67, "velocity": .9},
             {"start": 1, "end": 2, "pitch": 69, "velocity": .9}]
    assert [n["pitch"] for n in voice.melody(notes)] == [67, 69]


def test_drum_transcription(tmp_path):
    sr = 44100
    y = np.zeros(sr * 4)
    rng = np.random.default_rng(0)
    for i in range(8):  # 120 bpm: kick on 1/3, snare on 2/4, hats on eighths
        t0 = int(i * 0.5 * sr)
        tt = np.arange(int(0.25 * sr)) / sr
        if i % 2 == 0:
            y[t0:t0 + len(tt)] += 0.9 * np.sin(2 * np.pi * (60 + 80 * np.exp(-tt * 30)) * tt) * np.exp(-tt * 12)
        else:
            n = rng.normal(0, 1, len(tt)) * np.exp(-tt * 25)
            y[t0:t0 + len(tt)] += 0.5 * n + 0.4 * np.sin(2 * np.pi * 200 * tt) * np.exp(-tt * 20)
    for i in range(16):
        t0 = int(i * 0.25 * sr) + 200
        hh = np.diff(rng.normal(0, 1, int(0.04 * sr) + 1)) * np.exp(-np.arange(int(0.04 * sr)) / sr * 120)
        y[t0:t0 + len(hh)] += 0.15 * hh
    p = tmp_path / "d.wav"
    sf.write(p, y / np.abs(y).max(), sr)
    notes = drums.transcribe(str(p))
    kicks = [n["start"] for n in notes if n["pitch"] == 36]
    snares = [n["start"] for n in notes if n["pitch"] == 38]
    hats = [n for n in notes if n["pitch"] in (42, 46)]
    assert len(kicks) >= 3 and all(abs(k / 0.5 - round(k / 0.5)) < 0.1 and round(k / 0.5) % 2 == 0 for k in kicks)
    assert len(snares) >= 3
    assert len(hats) >= 8
