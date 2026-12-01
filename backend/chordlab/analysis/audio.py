"""Decoding and basic audio features (FFmpeg + librosa)."""
from __future__ import annotations

import json
import subprocess
from pathlib import Path

import numpy as np


class AudioError(RuntimeError):
    pass


def _has_ffprobe() -> bool:
    import shutil
    return shutil.which("ffprobe") is not None


def _ffmpeg_info(path: Path) -> str:
    """`ffmpeg -i` stream report (used when ffprobe isn't bundled, e.g. the desktop app)."""
    return subprocess.run(["ffmpeg", "-hide_banner", "-i", str(path)], capture_output=True, text=True).stderr


def probe_duration(path: Path) -> float:
    if not _has_ffprobe():
        import re
        m = re.search(r"Duration: (\d+):(\d+):(\d+(?:\.\d+)?)", _ffmpeg_info(path))
        if not m:
            raise AudioError("cannot read audio duration")
        return int(m[1]) * 3600 + int(m[2]) * 60 + float(m[3])
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", str(path)],
                         capture_output=True, text=True)
    try:
        return float(json.loads(out.stdout)["format"]["duration"])
    except Exception as e:  # noqa: BLE001
        raise AudioError(f"cannot read audio: {out.stderr.strip()[:300]}") from e


def decode(src: Path, dst_dir: Path) -> dict:
    """Create the working files: master.wav (44.1k stereo), analysis.wav (22.05k mono), play.mp3."""
    dst_dir.mkdir(parents=True, exist_ok=True)
    master = dst_dir / "master.wav"
    mono = dst_dir / "analysis.wav"
    play = dst_dir / "play.mp3"
    for args in (
        ["-ac", "2", "-ar", "44100", "-c:a", "pcm_s16le", str(master)],
        ["-ac", "1", "-ar", "22050", "-c:a", "pcm_s16le", str(mono)],
        ["-ac", "2", "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "192k", str(play)],
    ):
        r = subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(src), "-vn", *args], capture_output=True, text=True)
        if r.returncode != 0:
            raise AudioError(f"ffmpeg failed: {r.stderr.strip()[:300]}")
    return {"master": str(master), "analysis": str(mono), "play": str(play), "duration": probe_duration(master)}


def load_mono(path: Path, sr: int = 22050) -> tuple[np.ndarray, int]:
    import librosa
    y, sr = librosa.load(str(path), sr=sr, mono=True)
    return y, sr


def estimate_tuning(y: np.ndarray, sr: int) -> float:
    """Tuning deviation from A440 in fractions of a semitone (-0.5..0.5)."""
    import librosa
    try:
        return float(librosa.estimate_tuning(y=y, sr=sr, bins_per_octave=36))
    except Exception:  # noqa: BLE001
        return 0.0


def waveform_peaks(y: np.ndarray, n: int = 1200) -> list[float]:
    if len(y) == 0:
        return []
    hop = max(1, len(y) // n)
    trimmed = np.abs(y[: hop * (len(y) // hop)]).reshape(-1, hop)
    peaks = trimmed.max(axis=1)
    m = peaks.max() or 1.0
    return [round(float(p / m), 3) for p in peaks]


def beat_sync_chroma(y: np.ndarray, sr: int, beats: list[float], tuning: float = 0.0) -> np.ndarray:
    import librosa
    hop = 512
    chroma = librosa.feature.chroma_cqt(y=y, sr=sr, hop_length=hop, tuning=tuning)
    if len(beats) < 2:
        return chroma
    frames = librosa.time_to_frames(beats, sr=sr, hop_length=hop)
    frames = np.clip(frames, 0, chroma.shape[1] - 1)
    return librosa.util.sync(chroma, frames, aggregate=np.median)


def rms_per_interval(y: np.ndarray, sr: int, times: list[float]) -> list[float]:
    out = []
    for a, b in zip(times[:-1], times[1:]):
        seg = y[int(a * sr): max(int(a * sr) + 1, int(b * sr))]
        out.append(float(np.sqrt(np.mean(seg ** 2))) if len(seg) else 0.0)
    return out


def has_video(path: Path) -> str | None:
    """Return the video codec name if the file has a real video stream (not just cover art)."""
    if not _has_ffprobe():
        import re
        for line in _ffmpeg_info(path).splitlines():
            if "Video:" in line and "attached pic" not in line:
                m = re.search(r"Video: (\w+)", line)
                return m[1] if m else "video"
        return None
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v", "-show_entries",
                          "stream=codec_name:stream_disposition=attached_pic", "-of", "json", str(path)],
                         capture_output=True, text=True)
    try:
        for st in json.loads(out.stdout).get("streams", []):
            if not st.get("disposition", {}).get("attached_pic"):
                return st.get("codec_name")
    except Exception:  # noqa: BLE001
        return None
    return None


def extract_video(src: Path, dst: Path, max_height: int = 480) -> bool:
    """Silent, browser-friendly MP4 for in-sync playback (our own audio engine plays the sound)."""
    codec = has_video(src)
    if not codec:
        return False
    if _has_ffprobe():
        h = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=height",
                            "-of", "csv=p=0", str(src)], capture_output=True, text=True).stdout.strip()
    else:
        import re
        m = re.search(r"Video: .*?, (\d{2,5})x(\d{2,5})", _ffmpeg_info(src))
        h = m[2] if m else ""
    height = int(h) if h.isdigit() else 0
    if codec == "h264" and 0 < height <= max_height:
        args = ["-c:v", "copy"]
    else:
        args = ["-vf", f"scale=-2:'min({max_height},ih)'", "-c:v", "libx264", "-preset", "veryfast", "-crf", "28",
                "-pix_fmt", "yuv420p"]
    r = subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(src), "-an", *args, "-movflags", "+faststart", str(dst)],
                       capture_output=True, text=True)
    return r.returncode == 0 and dst.exists()
