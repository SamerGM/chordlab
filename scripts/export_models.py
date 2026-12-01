#!/usr/bin/env python3
"""Export the chord transformer to ONNX and copy Basic Pitch's ONNX model (run once, with the backend venv)."""
import json
import shutil
import sys
from pathlib import Path

import numpy as np
import torch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
from chordlab.analysis import chords_btc as cb  # noqa: E402

out = ROOT / "frontend" / "public" / "engine"
out.mkdir(parents=True, exist_ok=True)
m, cfg, mean, std = cb._load()


class W(torch.nn.Module):
    def __init__(self, m):
        super().__init__()
        self.m = m

    def forward(self, x):
        h, _ = self.m.self_attn_layers(x)
        return torch.softmax(self.m.output_layer(h), -1)


torch.onnx.export(W(m).eval(), (torch.randn(1, 108, 144),), str(out / "btc.onnx"), input_names=["x"], output_names=["p"],
                  opset_version=17, dynamo=False)
(out / "btc_meta.json").write_text(json.dumps({"mean": float(np.asarray(mean)), "std": float(np.asarray(std)), "labels": cb.LABELS}))
import basic_pitch  # noqa: E402
shutil.copy(Path(basic_pitch.ICASSP_2022_MODEL_PATH).with_suffix(".onnx") if not str(basic_pitch.ICASSP_2022_MODEL_PATH).endswith(".onnx")
            else basic_pitch.ICASSP_2022_MODEL_PATH, out / "nmp.onnx")
print("exported to", out)
