"""The on-device engine path (numpy DSP + ONNX models + unchanged pipeline) produces a full analysis."""
import asyncio
import json
from pathlib import Path

import numpy as np
import pytest

ENGINE = Path(__file__).resolve().parents[2] / "frontend" / "public" / "engine"
ort = pytest.importorskip("onnxruntime")


def _chord_audio(sr=22050):
    prog = [[60, 64, 67], [65, 69, 72], [67, 71, 74], [60, 64, 67]] * 3   # C F G C
    out = []
    for notes in prog:
        t = np.arange(int(sr * 2.0)) / sr
        x = sum(np.sin(2 * np.pi * 440 * 2 ** ((n - 69) / 12) * t) + 0.3 * np.sin(2 * np.pi * 440 * 2 ** ((n - 57) / 12) * t) for n in notes)
        env = np.minimum(1, t * 20) * np.exp(-t * 0.6)
        out.append(x * env)
        # a click on every beat (120 BPM) so the beat tracker has onsets
    y = np.concatenate(out).astype(np.float32) * 0.2
    for b in np.arange(0, len(y) / sr, 0.5):
        i = int(b * sr)
        y[i:i + 200] += np.random.default_rng(1).normal(0, 0.5, 200).astype(np.float32)[: len(y[i:i + 200])]
    return y


@pytest.mark.skipif(not (ENGINE / "btc.onnx").exists(), reason="engine models not exported")
def test_mobile_pipeline(tmp_path):
    """Runs in a subprocess: the mobile module patches the pipeline process-wide."""
    import os
    import subprocess
    import sys
    env = {k: v for k, v in os.environ.items() if not k.startswith("CHORDLAB_")}
    env.update(CHORDLAB_DATA=str(tmp_path), PYTHONPATH=str(Path(__file__).resolve().parents[1]))
    r = subprocess.run([sys.executable, __file__], env=env, capture_output=True, text=True, timeout=600)
    assert r.returncode == 0, r.stdout[-2000:] + r.stderr[-3000:]
    assert "MOBILE OK" in r.stdout


def _run():
    from chordlab import mobile as m   # first: it sets the engine's environment defaults
    from chordlab import config
    meta = json.loads((ENGINE / "btc_meta.json").read_text())
    m.init(meta["mean"], meta["std"])
    y = _chord_audio()
    sid = m.create_song("Synthetic", "", "file", "x.wav")
    (config.song_dir(sid) / "source.wav").write_bytes(b"RIFF")
    m.save_pcm(sid, y)
    fb, n = m.prepare(sid)
    f = np.frombuffer(fb, np.float32).reshape(n, 144)
    pad = (108 - n % 108) % 108
    f = np.pad(f, ((0, pad), (0, 0)))
    s = ort.InferenceSession(str(ENGINE / "btc.onnx"))
    p = np.concatenate([s.run(None, {"x": f[None, i * 108:(i + 1) * 108]})[0][0] for i in range(len(f) // 108)])
    m.save_probs(sid, p.astype(np.float32).tobytes(), n)
    wb, nw = m.bp_windows(sid)
    w = np.frombuffer(wb, np.float32).reshape(nw, 43844, 1)
    bs = ort.InferenceSession(str(ENGINE / "nmp.onnx"))
    outs = [bs.run(["StatefulPartitionedCall:1", "StatefulPartitionedCall:2", "StatefulPartitionedCall:0"], {"serving_default_input_2:0": w[i:i + 1]}) for i in range(nw)]
    cat = lambda k: np.concatenate([o[k] for o in outs]).astype(np.float32).tobytes()  # noqa: E731
    m.save_bp(sid, cat(0), cat(1), cat(2), nw)
    assert m.analyze(sid) == "ready"
    st, _, body = asyncio.run(m.request("GET", f"/api/songs/{sid}/analysis", "", {}, None))
    assert st == 200
    d = json.loads(body)
    roots = [c["label"].split(":")[0] for c in d["chords"] if c["label"] != "N"]
    assert {"C", "F", "G"} <= set(roots), roots
    assert d["key"]["name"].startswith("C"), d["key"]
    assert d["status"]["notes"]["status"] == "done", d["status"]
    print("MOBILE OK", d["key"]["name"], roots[:8])


if __name__ == "__main__":
    _run()
