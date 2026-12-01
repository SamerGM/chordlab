"""Song import: uploads, yt-dlp URLs, Google Drive / Dropbox share links."""
from __future__ import annotations

import re
import subprocess
import sys
import urllib.parse
from pathlib import Path

from . import config

ALLOWED_EXT = {".mp3", ".wav", ".flac", ".m4a", ".aac", ".ogg", ".opus", ".mp4", ".mov", ".webm", ".mkv", ".aiff", ".aif", ".wma"}
DRM_HOSTS = ("open.spotify.com", "spotify.com", "music.apple.com", "itunes.apple.com", "tidal.com", "deezer.com", "music.amazon")


class ImportErrorUser(ValueError):
    """Error with a message safe to show to the user."""


def classify_url(url: str) -> str:
    u = urllib.parse.urlparse(url.strip())
    if u.scheme not in ("http", "https"):
        raise ImportErrorUser("Only http(s) links are supported.")
    host = u.netloc.lower()
    if any(h in host for h in DRM_HOSTS):
        raise ImportErrorUser("Spotify, Apple Music, Tidal, Deezer and Amazon Music streams are DRM-protected and "
                              "cannot be imported. Use a YouTube/SoundCloud link or upload the file.")
    if "drive.google.com" in host or "docs.google.com" in host:
        return "gdrive"
    if "dropbox.com" in host:
        return "dropbox"
    if "icloud.com" in host:
        raise ImportErrorUser("iCloud links can't be fetched by a server. Use the file picker on your device "
                              "(it can browse iCloud Drive) to upload the file.")
    return "ytdlp"


def direct_link(url: str, kind: str) -> str:
    if kind == "gdrive":
        m = re.search(r"/d/([A-Za-z0-9_-]+)", url) or re.search(r"[?&]id=([A-Za-z0-9_-]+)", url)
        if not m:
            raise ImportErrorUser("Could not read the Google Drive file id from that link.")
        return f"https://drive.usercontent.google.com/download?id={m.group(1)}&export=download&confirm=t"
    if kind == "dropbox":
        u = urllib.parse.urlparse(url)
        q = dict(urllib.parse.parse_qsl(u.query))
        q["dl"] = "1"
        return urllib.parse.urlunparse(u._replace(query=urllib.parse.urlencode(q)))
    return url


def fetch_url(url: str, dest_dir: Path) -> dict:
    kind = classify_url(url)
    dest_dir.mkdir(parents=True, exist_ok=True)
    target = direct_link(url, kind)
    out_tmpl = str(dest_dir / "source.%(ext)s")
    # keep a <=480p video so the app can show it in sync with the chords (audio quality is unaffected:
    # best audio is merged in); falls back to audio-only when a site has no video
    fmt = ("bv*[height<=480][vcodec^=avc1]+ba/bv*[height<=480]+ba/b[height<=480]/bestaudio/best"
           if config.KEEP_VIDEO and kind == "ytdlp" else "bestaudio/best")
    cmd = [sys.executable, "-m", "yt_dlp", "--no-playlist", "--no-progress", "-f", fmt, "--merge-output-format", "mp4",
           "--max-filesize", f"{config.MAX_UPLOAD_MB}M", "--match-filter", f"duration < {config.MAX_DURATION_S} | !duration",
           "--print-json", "--no-simulate", "-o", out_tmpl, target]
    if kind != "ytdlp":
        cmd[3:3] = ["--force-generic-extractor"]
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=900)
    if r.returncode != 0:
        msg = r.stderr.strip().splitlines()[-1] if r.stderr.strip() else "download failed"
        raise ImportErrorUser(f"Download failed: {msg[:300]}")
    import json
    info = {}
    for line in r.stdout.splitlines():
        if line.startswith("{"):
            info = json.loads(line)
    files = list(dest_dir.glob("source.*"))
    if not files:
        raise ImportErrorUser("Download produced no file.")
    return {"title": info.get("track") or info.get("title") or Path(urllib.parse.urlparse(url).path).stem or "Untitled",
            "artist": info.get("artist") or info.get("uploader") or "", "path": str(files[0])}


def update_ytdlp() -> str:
    r = subprocess.run([sys.executable, "-m", "pip", "install", "-U", "yt-dlp"], capture_output=True, text=True)
    return (r.stdout + r.stderr).strip().splitlines()[-1] if (r.stdout or r.stderr) else "done"


def safe_ext(filename: str) -> str:
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXT:
        raise ImportErrorUser(f"Unsupported file type {ext or '(none)'}.")
    return ext


def youtube_id(url: str) -> str | None:
    """Video id for YouTube links (used to embed the original video when no local copy exists)."""
    m = re.search(r"(?:youtube\.com/(?:watch\?(?:.*&)?v=|shorts/|embed/|live/)|youtu\.be/)([A-Za-z0-9_-]{11})", url or "")
    return m.group(1) if m else None
