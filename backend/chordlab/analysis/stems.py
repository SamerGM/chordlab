"""Stem separation with Demucs (subprocess, so its memory is released after each job)."""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path

from .. import config

STEMS_4 = ["vocals", "drums", "bass", "other"]
STEMS_6 = ["vocals", "drums", "bass", "guitar", "piano", "other"]


def available() -> bool:
    try:
        import demucs  # noqa: F401
        return True
    except Exception:  # noqa: BLE001
        return False


def separate(master_wav: Path, out_dir: Path, model: str | None = None) -> dict[str, str]:
    model = model or config.DEMUCS_MODEL
    out_dir.mkdir(parents=True, exist_ok=True)
    tmp = out_dir / "_demucs"
    env = {**os.environ, "TORCH_HOME": str(config.MODELS_DIR / "torch"), "OMP_NUM_THREADS": str(config.THREADS)}
    cmd = [sys.executable, "-m", "demucs", "-n", model, "-o", str(tmp), "--mp3", "--mp3-bitrate", "192",
           "-j", "1", "--segment", "7" if model.startswith("htdemucs") else "10", str(master_wav)]
    r = subprocess.run(cmd, capture_output=True, text=True, env=env, timeout=3600)
    if r.returncode != 0:
        lines = [ln for ln in r.stderr.strip().splitlines() if ln.strip()]
        raise RuntimeError(f"demucs failed: {lines[-1][:300] if lines else r.returncode}")
    produced = next((tmp / model).glob("*"))
    stems = {}
    for f in produced.glob("*.mp3"):
        dst = out_dir / f.name
        shutil.move(str(f), dst)
        stems[f.stem] = str(dst)
    shutil.rmtree(tmp, ignore_errors=True)
    return stems


def accompaniment(stems: dict[str, str], out: Path) -> Path | None:
    """Mix every non-vocal, non-drum stem (used for cleaner chord/note analysis)."""
    parts = [p for k, p in stems.items() if k not in ("vocals", "drums")]
    if not parts:
        return None
    args = ["ffmpeg", "-y", "-v", "error"]
    for p in parts:
        args += ["-i", p]
    args += ["-filter_complex", f"amix=inputs={len(parts)}:normalize=0", "-ac", "1", "-ar", "22050", str(out)]
    r = subprocess.run(args, capture_output=True, text=True)
    return out if r.returncode == 0 else None


# ---------------------------------------------------------------- advanced stems
ADVANCED_LABELS = {
    "leadvocals": "Lead vocals", "backingvocals": "Backing vocals", "leadguitar": "Lead guitar",
    "rhythmguitar": "Rhythm guitar", "advpiano": "Piano", "advdrums": "Drums", "advbass": "Bass", "advother": "Other",
}


def karaoke_available() -> bool:
    try:
        import audio_separator  # noqa: F401
        return True
    except Exception:  # noqa: BLE001
        return False


def _to_mp3(src: Path, dst: Path) -> None:
    r = subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(src), "-c:a", "libmp3lame", "-b:a", "192k", str(dst)],
                       capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(r.stderr.strip()[-200:])


def split_vocals(vocals: Path, work: Path) -> tuple[Path, Path]:
    """Lead vs backing vocals with a UVR karaoke model, run on the isolated vocal stem."""
    import logging
    from audio_separator.separator import Separator
    work.mkdir(parents=True, exist_ok=True)
    sep = Separator(output_dir=str(work), model_file_dir=str(config.MODELS_DIR / "uvr"), log_level=logging.WARNING,
                    output_format="WAV")
    sep.load_model(model_filename=config.KARAOKE_MODEL)
    outs = [work / o if not Path(o).is_absolute() else Path(o) for o in sep.separate(str(vocals))]
    lead = next(o for o in outs if "(Vocals)" in o.name)
    backing = next(o for o in outs if "(Instrumental)" in o.name)
    return lead, backing


def advanced(song_dir: Path) -> dict:
    """6-stem separation + lead/backing vocals + lead/rhythm guitar. Returns {name: path} (non-overlapping set)."""
    from . import guitar_split, notes as notemod
    sd = song_dir / "stems"
    work = song_dir / "_adv"
    work.mkdir(exist_ok=True)
    six = {p.stem: p for p in (sd / "six").glob("*.mp3")} if (sd / "six").exists() else {}
    if "guitar" not in six:
        six = {k: Path(v) for k, v in separate(song_dir / "master.wav", sd / "six", "htdemucs_6s").items()}
    out: dict[str, str] = {}
    info: dict = {}
    notes_out: dict[str, list] = {}
    for name in ("drums", "bass", "piano", "other"):
        if name in six:
            dst = sd / f"adv{name}.mp3"
            shutil.copyfile(six[name], dst)
            out[f"adv{name}"] = str(dst)
    # vocals -> lead + backing (falls back to one vocal stem if the karaoke model is unavailable)
    if "vocals" in six:
        try:
            lead, backing = split_vocals(six["vocals"], work / "voc")
            _to_mp3(lead, sd / "leadvocals.mp3")
            _to_mp3(backing, sd / "backingvocals.mp3")
            out["leadvocals"], out["backingvocals"] = str(sd / "leadvocals.mp3"), str(sd / "backingvocals.mp3")
        except Exception as e:  # noqa: BLE001
            info["vocals_split"] = f"unavailable: {str(e)[:120]}"
            shutil.copyfile(six["vocals"], sd / "leadvocals.mp3")
            out["leadvocals"] = str(sd / "leadvocals.mp3")
    # guitar -> lead + rhythm (pitch-informed masking)
    if "guitar" in six:
        gnotes = notemod.transcribe(six["guitar"], min_hz=70, max_hz=1500)["notes"]
        gi = guitar_split.split_file(str(six["guitar"]), str(work / "lead.wav"), str(work / "rhythm.wav"), gnotes)
        lead_ids = {id(n) for n in guitar_split.lead_notes(gnotes)}
        notes_out["guitar"] = gnotes
        notes_out["leadguitar"] = [n for n in gnotes if id(n) in lead_ids]
        notes_out["rhythmguitar"] = [n for n in gnotes if id(n) not in lead_ids]
        _to_mp3(work / "lead.wav", sd / "leadguitar.mp3")
        _to_mp3(work / "rhythm.wav", sd / "rhythmguitar.mp3")
        out["leadguitar"], out["rhythmguitar"] = str(sd / "leadguitar.mp3"), str(sd / "rhythmguitar.mp3")
        info["guitar_split"] = gi
    if "piano" in six:
        notes_out["piano"] = notemod.transcribe(six["piano"], min_hz=27, max_hz=4200)["notes"]
    shutil.rmtree(work, ignore_errors=True)
    order = ["leadvocals", "backingvocals", "leadguitar", "rhythmguitar", "advpiano", "advbass", "advdrums", "advother"]
    return {"stems": [k for k in order if k in out], "info": info, "notes": notes_out}
