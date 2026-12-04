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
           if config.song_option(dest_dir.name, "video", config.KEEP_VIDEO) and kind == "ytdlp" else "bestaudio/best")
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


def search(query: str, source: str = "youtube", limit: int = 12) -> list[dict]:
    """Search YouTube or SoundCloud with yt-dlp (no API key). Returns light result dicts for the app."""
    import json
    prefix = {"youtube": "ytsearch", "soundcloud": "scsearch"}.get(source)
    if not prefix:
        raise ImportErrorUser("Unknown search source")
    q = query.strip()[:200]
    if not q:
        return []
    cmd = [sys.executable, "-m", "yt_dlp", "--flat-playlist", "-J", "--no-warnings", f"{prefix}{int(limit)}:{q}"]
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
    if r.returncode != 0:
        msg = r.stderr.strip().splitlines()[-1] if r.stderr.strip() else "search failed"
        raise ImportErrorUser(f"Search failed: {msg[:200]}")
    data = json.loads(r.stdout or "{}")
    out = []
    for e in data.get("entries") or []:
        url = e.get("webpage_url") or e.get("url") or ""
        if source == "youtube" and e.get("id") and not url.startswith("http"):
            url = f"https://www.youtube.com/watch?v={e['id']}"
        thumbs = e.get("thumbnails") or []
        thumb = (thumbs[-1].get("url") if thumbs else None) or (f"https://i.ytimg.com/vi/{e['id']}/mqdefault.jpg" if source == "youtube" and e.get("id") else None)
        out.append({"id": e.get("id"), "url": url, "title": e.get("title") or "", "channel": e.get("channel") or e.get("uploader") or "",
                    "duration": e.get("duration"), "views": e.get("view_count"), "thumbnail": thumb, "source": source})
    return out


def _vtt_text(vtt: str) -> str:
    """Plain lines from a WebVTT / SRV caption file (timing and markup removed, repeats collapsed)."""
    out: list[str] = []
    for ln in vtt.replace("\r", "").split("\n"):
        s = ln.strip()
        if not s or s == "WEBVTT" or "-->" in s or s.isdigit() or s.startswith(("Kind:", "Language:", "NOTE", "STYLE")):
            continue
        s = re.sub(r"<[^>]+>", "", s).strip()
        if s and (not out or out[-1] != s):
            out.append(s)
    return "\n".join(out)


def video_text(url: str) -> dict:
    """Description and the uploader's own subtitles of a video (auto-generated captions are ignored)."""
    import urllib.request
    try:
        import yt_dlp
    except ImportError as e:  # pragma: no cover
        raise RuntimeError("yt-dlp not installed") from e
    with yt_dlp.YoutubeDL({"skip_download": True, "quiet": True, "no_warnings": True, "noplaylist": True}) as y:
        info = y.extract_info(url, download=False)
    subs = []
    for lang, tracks in (info.get("subtitles") or {}).items():
        if lang == "live_chat":
            continue
        tr = next((t for t in tracks if t.get("ext") == "vtt"), tracks[0] if tracks else None)
        if not tr:
            continue
        try:
            with urllib.request.urlopen(tr["url"], timeout=20) as r:  # noqa: S310 - YouTube caption URL
                subs.append({"lang": lang, "text": _vtt_text(r.read(2_000_000).decode("utf-8", "replace"))})
        except Exception:  # noqa: BLE001
            continue
    return {"title": info.get("title", ""), "channel": info.get("uploader", ""), "description": info.get("description") or "", "subtitles": subs}
