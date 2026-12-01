# PyInstaller spec for ChordLab Desktop (Windows / macOS / Linux). Build: pyinstaller desktop/chordlab.spec
# Expects: frontend/dist (web build), desktop/build/models (model weights), desktop/build/bin (ffmpeg).
import os
import sys
from pathlib import Path

from PyInstaller.utils.hooks import collect_all, collect_data_files, collect_dynamic_libs, collect_submodules

ROOT = Path(SPECPATH).resolve().parent
sys.path.insert(0, str(ROOT / "backend"))

datas, binaries, hidden = [], [], []
for pkg in ["demucs", "audio_separator", "librosa", "madmom", "basic_pitch", "faster_whisper", "ctranslate2", "music21",
            "resampy", "mir_eval", "pretty_midi", "reportlab", "lameenc", "soundfile", "yt_dlp", "onnxruntime", "dora",
            "julius", "openunmix", "treetable", "lazy_loader", "sklearn", "pooch", "soxr", "numba", "llvmlite", "sqlmodel",
            "huey", "uvicorn", "rotary_embedding_torch", "samplerate", "diffq", "einops", "beartype"]:
    try:
        d, b, h = collect_all(pkg)
        datas += d
        binaries += b
        hidden += h
    except Exception as e:  # noqa: BLE001
        print("skip", pkg, e)
hidden += collect_submodules("chordlab")
datas += collect_data_files("chordlab", include_py_files=False)
datas += [(str(ROOT / "frontend" / "dist"), "web")]
if (ROOT / "desktop" / "build" / "models").exists():
    datas += [(str(ROOT / "desktop" / "build" / "models"), "models")]
if (ROOT / "desktop" / "build" / "bin").exists():
    binaries += [(str(p), "bin") for p in (ROOT / "desktop" / "build" / "bin").iterdir()]
hidden += ["uvicorn.logging", "uvicorn.loops.auto", "uvicorn.protocols.http.auto", "uvicorn.protocols.websockets.auto",
           "uvicorn.lifespan.on", "tkinter", "huey.consumer", "multipart", "python_multipart",
           # pkg_resources (PyInstaller runtime hook) needs these when they are not vendored
           "backports", "backports.tarfile", "jaraco.text", "jaraco.functools", "jaraco.context", "more_itertools", "platformdirs"]

a = Analysis([str(ROOT / "desktop" / "launcher.py")], pathex=[str(ROOT / "backend")], binaries=binaries, datas=datas,
             hiddenimports=hidden, excludes=["tensorflow", "triton", "nvidia", "Cython", "pyximport", "matplotlib", "IPython", "jupyter", "pytest", "torch.utils.tensorboard",
                                             "coremltools", "tflite_runtime"],
             noarchive=False)
pyz = PYZ(a.pure)
icon = str(ROOT / "desktop" / ("icon.ico" if sys.platform == "win32" else "icon.icns"))
exe = EXE(pyz, a.scripts, [], exclude_binaries=True, name="ChordLab", console=False, icon=icon if os.path.exists(icon) else None)
coll = COLLECT(exe, a.binaries, a.datas, name="ChordLab")
if sys.platform == "darwin":
    app = BUNDLE(coll, name="ChordLab.app", icon=icon if os.path.exists(icon) else None, bundle_identifier="com.samer.chordlab",
                 info_plist={"NSMicrophoneUsageDescription": "ChordLab listens to detect chords and tune your instrument.",
                             "NSHighResolutionCapable": True, "LSMinimumSystemVersion": "12.0"})
