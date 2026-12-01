"""Download every model the desktop app bundles into desktop/build/models, and a static ffmpeg into desktop/build/bin."""
import os
import shutil
import stat
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "desktop" / "build"
M = OUT / "models"
M.mkdir(parents=True, exist_ok=True)
os.environ["TORCH_HOME"] = str(M / "torch")
os.environ["HF_HOME"] = str(M / "hf")

import imageio_ffmpeg  # noqa: E402
b = OUT / "bin"
b.mkdir(exist_ok=True)
exe = "ffmpeg.exe" if sys.platform == "win32" else "ffmpeg"
shutil.copy(imageio_ffmpeg.get_ffmpeg_exe(), b / exe)
(b / exe).chmod((b / exe).stat().st_mode | stat.S_IEXEC)
os.environ["PATH"] = str(b) + os.pathsep + os.environ.get("PATH", "")   # audio-separator checks for ffmpeg

from demucs.pretrained import get_model  # noqa: E402
get_model("htdemucs")
get_model("htdemucs_6s")
from audio_separator.separator import Separator  # noqa: E402
Separator(model_file_dir=str(M / "uvr")).load_model(model_filename="UVR_MDXNET_KARA_2.onnx")
from faster_whisper import download_model  # noqa: E402
download_model("small", output_dir=str(M / "whisper-small"))   # flat folder, no symlinks (macOS app bundles)
shutil.rmtree(M / "hf", ignore_errors=True)

print("models + ffmpeg ready:", sum(f.stat().st_size for f in OUT.rglob("*") if f.is_file()) // 2**20, "MB")
