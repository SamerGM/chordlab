"""ChordLab Desktop: the full ChordLab engine (chords, stems, lyrics, sheet music) on your own computer.

Starts the web app on http://127.0.0.1:<port>, opens it in your browser, and shows a small control window.
"Let my phone connect" makes it reachable on your Wi-Fi with an access code, so the phone app can hand it
heavy jobs (stem separation) or use it as its engine.
"""
from __future__ import annotations

import json
import os
import platform
import secrets
import socket
import subprocess
import sys
import threading
import time
import webbrowser
from pathlib import Path

APP = "ChordLab"
FROZEN = getattr(sys, "frozen", False)
RES = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parents[1]))


def data_dir() -> Path:
    if platform.system() == "Windows":
        base = Path(os.environ.get("LOCALAPPDATA", Path.home() / "AppData" / "Local"))
    elif platform.system() == "Darwin":
        base = Path.home() / "Library" / "Application Support"
    else:
        base = Path(os.environ.get("XDG_DATA_HOME", Path.home() / ".local" / "share"))
    d = base / APP
    d.mkdir(parents=True, exist_ok=True)
    return d


def _dispatch_module() -> None:
    """The backend runs `sys.executable -m demucs|yt_dlp ...`; in the frozen app sys.executable is this launcher."""
    if len(sys.argv) > 2 and sys.argv[1] == "-m":
        import runpy
        mod = sys.argv[2]
        sys.argv = [mod] + sys.argv[3:]
        runpy.run_module(mod, run_name="__main__", alter_sys=True)
        sys.exit(0)


def _setup_env() -> dict:
    data = data_dir()
    settings_path = data / "desktop.json"
    try:
        settings = json.loads(settings_path.read_text())
    except Exception:  # noqa: BLE001
        settings = {}
    settings.setdefault("lan", False)
    settings.setdefault("token", secrets.token_urlsafe(6))
    settings.setdefault("port", 8000)
    settings_path.write_text(json.dumps(settings, indent=1))
    models = RES / "models" if (RES / "models").exists() else data / "models"
    bin_dir = RES / "bin"
    if bin_dir.exists():
        os.environ["PATH"] = str(bin_dir) + os.pathsep + os.environ.get("PATH", "")
    os.environ.update({
        "CHORDLAB_DATA": str(data / "library"),
        "CHORDLAB_MODELS": str(models),
        "TORCH_HOME": str(models / "torch"),
        "HF_HOME": str(models / "hf"),
        "CHORDLAB_FRONTEND_DIST": str(RES / "web"),
        "CHORDLAB_IMMEDIATE": "0",
        "CHORDLAB_THREADS": str(max(2, (os.cpu_count() or 4) - 1)),
    })
    os.environ.setdefault("CHORDLAB_AUTO_STEMS", "1")
    os.environ.setdefault("CHORDLAB_AUTO_LYRICS", "1")
    (data / "library").mkdir(exist_ok=True)
    return {"settings": settings, "settings_path": settings_path, "data": data}


def _quiet_subprocess() -> None:
    """No console windows popping up for ffmpeg/demucs on Windows."""
    if platform.system() != "Windows":
        return
    orig = subprocess.Popen.__init__

    def init(self, *a, **k):  # noqa: ANN001
        k.setdefault("creationflags", 0x08000000)  # CREATE_NO_WINDOW
        orig(self, *a, **k)
    subprocess.Popen.__init__ = init  # type: ignore[method-assign]


def lan_ip() -> str:
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))
        return s.getsockname()[0]
    except Exception:  # noqa: BLE001
        return "127.0.0.1"
    finally:
        s.close()


def free_port(preferred: int) -> int:
    for p in [preferred] + list(range(8001, 8100)):
        with socket.socket() as s:
            try:
                s.bind(("0.0.0.0", p))
                return p
            except OSError:
                continue
    return preferred


class Engine:
    def __init__(self, ctx: dict):
        self.ctx = ctx
        self.server = None
        self.thread = None
        self.consumer = None
        self.port = free_port(ctx["settings"]["port"])

    def start(self) -> None:
        import uvicorn
        from chordlab import api, config, db, tasks
        db.init()
        s = self.ctx["settings"]
        config.TOKEN = s["token"] if s["lan"] else ""
        host = "0.0.0.0" if s["lan"] else "127.0.0.1"
        self.server = uvicorn.Server(uvicorn.Config(api.app, host=host, port=self.port, log_level="warning"))
        self.thread = threading.Thread(target=self.server.run, daemon=True)
        self.thread.start()
        if self.consumer is None:
            from huey.consumer import Consumer
            self.consumer = Consumer(tasks.huey, workers=1, worker_type="thread")
            self.consumer.start()
        for _ in range(100):
            if self.server.started:
                return
            time.sleep(0.1)

    def restart(self) -> None:
        if self.server:
            self.server.should_exit = True
            self.thread.join(timeout=5)
        self.start()

    def stop(self) -> None:
        if self.server:
            self.server.should_exit = True
        if self.consumer:
            try:
                self.consumer.stop(graceful=False)
            except Exception:  # noqa: BLE001
                pass

    @property
    def local_url(self) -> str:
        return f"http://127.0.0.1:{self.port}"

    @property
    def lan_url(self) -> str:
        return f"http://{lan_ip()}:{self.port}"


def gui(engine: Engine) -> None:
    import tkinter as tk
    from tkinter import ttk
    ctx = engine.ctx
    root = tk.Tk()
    root.title("Chord Lab")
    root.geometry("440x300")
    root.resizable(False, False)
    frm = ttk.Frame(root, padding=16)
    frm.pack(fill="both", expand=True)
    ttk.Label(frm, text="Chord Lab is running", font=("Helvetica", 15, "bold")).pack(anchor="w")
    ttk.Label(frm, text="Chords, stems, lyrics and sheet music — all on this computer.").pack(anchor="w", pady=(2, 10))
    ttk.Button(frm, text="Open Chord Lab", command=lambda: webbrowser.open(engine.local_url)).pack(fill="x")
    lan = tk.BooleanVar(value=ctx["settings"]["lan"])
    info = tk.StringVar()

    def refresh() -> None:
        if lan.get():
            info.set(f"On your phone (same Wi-Fi), Settings → ChordLab Desktop:\n"
                     f"Address:  {engine.lan_url}\nAccess token:  {ctx['settings']['token']}")
        else:
            info.set("Only this computer can use ChordLab.")

    def toggle() -> None:
        ctx["settings"]["lan"] = lan.get()
        ctx["settings_path"].write_text(json.dumps(ctx["settings"], indent=1))
        engine.restart()
        refresh()

    ttk.Checkbutton(frm, text="Let my phone connect (same Wi-Fi)", variable=lan, command=toggle).pack(anchor="w", pady=(12, 4))
    ttk.Label(frm, textvariable=info, justify="left", font=("Courier", 11)).pack(anchor="w")
    row = ttk.Frame(frm)
    row.pack(fill="x", side="bottom")

    def open_folder() -> None:
        p = str(ctx["data"] / "library")
        if platform.system() == "Windows":
            os.startfile(p)  # type: ignore[attr-defined]
        else:
            subprocess.Popen(["open" if platform.system() == "Darwin" else "xdg-open", p])
    ttk.Button(row, text="Song files", command=open_folder).pack(side="left")
    ttk.Button(row, text="Quit", command=lambda: (engine.stop(), root.destroy())).pack(side="right")
    refresh()
    root.protocol("WM_DELETE_WINDOW", lambda: (engine.stop(), root.destroy()))
    root.mainloop()


def _log_to_file() -> None:
    """Windowed apps have no console: keep a log (and never crash on print/logging)."""
    log = open(data_dir() / "chordlab.log", "a", buffering=1, encoding="utf-8", errors="replace")
    if sys.stdout is None or FROZEN:
        sys.stdout = log
    if sys.stderr is None or FROZEN:
        sys.stderr = log


def main() -> None:
    if sys.stdout is None or sys.stderr is None:   # child processes (-m demucs) of a windowed app
        sys.stdout = sys.stdout or open(os.devnull, "w")
        sys.stderr = sys.stderr or open(os.devnull, "w")
    _dispatch_module()
    _log_to_file()
    ctx = _setup_env()
    _quiet_subprocess()
    sys.path.insert(0, str(RES / "backend")) if (RES / "backend").exists() else None
    engine = Engine(ctx)
    engine.start()
    if "--headless" in sys.argv:
        print(f"ChordLab running at {engine.local_url}", flush=True)
        (data_dir() / "running.txt").write_text(engine.local_url)
        try:
            while True:
                time.sleep(3600)
        except KeyboardInterrupt:
            engine.stop()
        return
    webbrowser.open(engine.local_url)
    gui(engine)
    os._exit(0)


if __name__ == "__main__":
    main()
