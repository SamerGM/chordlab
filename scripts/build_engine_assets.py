#!/usr/bin/env python3
"""Assemble the on-device engine assets into frontend/public (phone app / browser engine).

  pyodide/      Python runtime + the scientific packages the backend needs (from a Pyodide release)
  pywheels/     pure-Python wheels (FastAPI, SQLModel, reportlab, pretty_midi, ...)
  engine/       chordlab.zip (backend source), btc.onnx + btc_meta.json (chords), nmp.onnx (notes)
  ort/          onnxruntime-web WebAssembly
  models/       Whisper (transformers.js), when --whisper DIR is given

Usage: build_engine_assets.py --pyodide /path/to/pyodide-0.27.7/pyodide [--wheels DIR] [--whisper DIR]
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PUB = ROOT / "frontend" / "public"
PY_PACKAGES = ["numpy", "scipy", "pydantic", "sqlalchemy", "sqlite3", "anyio", "micropip", "pillow",
               "charset-normalizer", "pyyaml", "regex"]
WHEELS = ["fastapi==0.115.12", "starlette==0.46.2", "python-multipart==0.0.20", "sqlmodel==0.0.24", "mido==1.3.3",
          "pretty_midi==0.2.11.post0", "huey==3.5.4", "reportlab==4.4.1", "six==1.17.0"]
CORE = ["pyodide.mjs", "pyodide.asm.js", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"]


def closure(lock: dict, names: list[str]) -> set[str]:
    pk = lock["packages"]
    out, todo = set(), [n.lower().replace("_", "-") for n in names]
    while todo:
        n = todo.pop()
        if n in out:
            continue
        out.add(n)
        todo += [d.lower().replace("_", "-") for d in pk[n]["depends"]]
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--pyodide", required=True)
    ap.add_argument("--wheels")
    ap.add_argument("--whisper")
    a = ap.parse_args()
    src = Path(a.pyodide)
    dst = PUB / "pyodide"
    shutil.rmtree(dst, ignore_errors=True)
    dst.mkdir(parents=True)
    lock = json.loads((src / "pyodide-lock.json").read_text())
    need = closure(lock, PY_PACKAGES)
    for f in CORE:
        shutil.copy(src / f, dst / f)
    for n in sorted(need):
        shutil.copy(src / lock["packages"][n]["file_name"], dst / lock["packages"][n]["file_name"])
    print(f"pyodide: {len(need)} packages", sorted(need))

    wd = PUB / "pywheels"
    shutil.rmtree(wd, ignore_errors=True)
    wd.mkdir()
    if a.wheels:
        for w in Path(a.wheels).glob("*.whl"):
            shutil.copy(w, wd / w.name)
    else:
        subprocess.check_call([sys.executable, "-m", "pip", "download", "--no-deps", "--only-binary=:all:", "--platform", "any",
                               "--python-version", "3.12", "-q", "-d", str(wd), *WHEELS])
    (wd / "index.json").write_text(json.dumps(sorted(p.name for p in wd.glob("*.whl"))))

    eng = PUB / "engine"
    eng.mkdir(exist_ok=True)
    with zipfile.ZipFile(eng / "chordlab.zip", "w", zipfile.ZIP_DEFLATED) as z:
        base = ROOT / "backend" / "chordlab"
        for p in base.rglob("*"):
            if p.is_dir() or "__pycache__" in p.parts or p.suffix in (".pt", ".pyc"):
                continue
            z.write(p, Path("chordlab") / p.relative_to(base))
    for f in ("btc.onnx", "btc_meta.json", "nmp.onnx"):
        if not (eng / f).exists():
            sys.exit(f"missing frontend/public/engine/{f} (run scripts/export_models.py)")

    ort = PUB / "ort"
    shutil.rmtree(ort, ignore_errors=True)
    ort.mkdir()
    od = ROOT / "frontend" / "node_modules" / "onnxruntime-web" / "dist"
    for f in od.glob("ort-wasm-simd-threaded*"):
        if f.suffix in (".wasm", ".mjs") and "jsep" not in f.name:
            shutil.copy(f, ort / f.name)

    ortf = PUB / "ort-tf"
    shutil.rmtree(ortf, ignore_errors=True)
    ortf.mkdir()
    nested = ROOT / "frontend" / "node_modules" / "@huggingface" / "transformers" / "node_modules" / "onnxruntime-web" / "dist"
    for f in (nested if nested.exists() else od).glob("ort-wasm-simd-threaded.*"):
        if f.suffix in (".wasm", ".mjs"):   # transformers.js imports the full build (may load the jsep variant)
            shutil.copy(f, ortf / f.name)

    if a.whisper:
        md = PUB / "models"
        shutil.rmtree(md, ignore_errors=True)
        shutil.copytree(a.whisper, md, ignore=shutil.ignore_patterns(".git*", "*.md"))
    print("engine assets ready")


if __name__ == "__main__":
    main()
