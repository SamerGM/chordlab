"""Exports: PDF chord sheets, chord MIDI, MusicXML, ASCII tab, audio mixes."""
from __future__ import annotations

import io
import subprocess
from pathlib import Path

from .theory.chords import Chord, note_name
from .theory.shapes import shapes_for
from .theory.simplify import simplify_segments
from .theory.tab import ascii_tab, assign_frets


# ---------------------------------------------------------------- chord helpers
def prepare_chords(chords: list[dict], transpose: int = 0, capo: int = 0, level: str = "advanced",
                   flats: bool | None = None) -> list[dict]:
    segs = simplify_segments(chords, level)
    out = []
    for s in segs:
        c = Chord.parse(s["label"]).transpose(transpose - capo, flats)
        out.append({**s, "label": c.label(), "display": c.display()})
    return out


def chords_per_bar(chords: list[dict], beats: dict) -> list[list[str]]:
    """Return per-bar list of chord display names at each beat (None when unchanged)."""
    bt, pos = beats.get("beats", []), beats.get("positions", [])
    if not bt:
        return [[c["display"]] for c in chords]
    bars: list[list[str]] = []
    prev = None
    ci = 0
    for t, p in zip(bt, pos):
        while ci + 1 < len(chords) and chords[ci + 1]["start"] <= t + 0.03:
            ci += 1
        cur = chords[ci]["display"] if chords and chords[ci]["start"] <= t + 0.03 else "N.C."
        if p == 1 or not bars:
            bars.append([])
        bars[-1].append(cur if cur != prev else "")
        prev = cur
    return bars


# ---------------------------------------------------------------- PDF
def pdf_sheet(title: str, artist: str, analysis: dict, *, transpose: int = 0, capo: int = 0, level: str = "advanced",
              bars_per_line: int = 4, show_lyrics: bool = True, show_diagrams: bool = True,
              instrument: str = "guitar", tuning: str = "standard") -> bytes:
    from reportlab.lib.colors import HexColor
    from reportlab.lib.pagesizes import A4
    from reportlab.pdfgen import canvas

    chords = prepare_chords(analysis["chords"], transpose, capo, level)
    beats = analysis.get("beats") or {}
    bars = chords_per_bar(chords, beats)
    W, H = A4
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    c.setTitle(title)
    margin = 40
    y = H - margin

    def header():
        nonlocal y
        c.setFont("Helvetica-Bold", 18)
        c.drawString(margin, y, title or "Untitled")
        y -= 18
        c.setFont("Helvetica", 10)
        kd = analysis.get("key") or {}
        key_txt = f"{note_name((kd['root'] + transpose) % 12)} {kd['mode']}" if "root" in kd else "?"
        meta = [artist, f"Key: {key_txt}",
                f"BPM: {beats.get('bpm', '?')}", f"Time: {beats.get('time_signature', '4/4')}"]
        if capo:
            meta.append(f"Capo {capo}")
        if level != "advanced":
            meta.append(f"Level: {level}")
        c.drawString(margin, y, "   ·   ".join(m for m in meta if m))
        y -= 22

    header()
    # diagrams of unique chords
    if show_diagrams and instrument != "piano":
        uniq = []
        for ch in chords:
            if ch["label"] != "N" and ch["label"] not in uniq:
                uniq.append(ch["label"])
        dx, size = 62, 44
        x = margin
        for lab in uniq[:24]:
            shp = shapes_for(lab, instrument, tuning, 0, 1)
            if not shp:
                continue
            if x + dx > W - margin:
                x = margin
                y -= size + 34
            _diagram(c, x, y - size - 8, size, shp[0], Chord.parse(lab).display())
            x += dx
        y -= size + 44
    # lyrics with chords
    lines = (analysis.get("lyrics") or {}).get("lines") if show_lyrics else None
    sections = analysis.get("sections") or []
    if lines:
        from .analysis.lyrics import align_chords
        lines = align_chords(lines, prepare_chords(analysis["chords"], transpose, capo, level))
        sec_i = 0
        for line in lines:
            if y < margin + 40:
                c.showPage()
                y = H - margin
            while sec_i < len(sections) and sections[sec_i]["start"] <= line["start"] + 0.5:
                c.setFont("Helvetica-Bold", 11)
                c.setFillColor(HexColor("#b45309"))
                c.drawString(margin, y, f"[{sections[sec_i].get('name', sections[sec_i]['label'])}]")
                c.setFillColor(HexColor("#000000"))
                y -= 16
                sec_i += 1
            x = margin
            c.setFont("Helvetica", 11)
            for w in line["words"]:
                txt = w["word"] + " "
                wid = c.stringWidth(txt, "Helvetica", 11)
                if w["chords"]:
                    c.setFont("Helvetica-Bold", 10)
                    c.setFillColor(HexColor("#1d4ed8"))
                    c.drawString(x, y, " ".join(Chord.parse(lb).display() for lb in w["chords"]))
                    c.setFillColor(HexColor("#000000"))
                    c.setFont("Helvetica", 11)
                c.drawString(x, y - 12, txt)
                x += max(wid, 8)
                if x > W - margin - 40:
                    x = margin
                    y -= 30
            y -= 34
        c.showPage()
        y = H - margin
        c.setFont("Helvetica-Bold", 12)
        c.drawString(margin, y, "Chord chart")
        y -= 20
    # bar grid
    cell_w = (W - 2 * margin) / bars_per_line
    row_h = 26
    sec_starts = {}
    bt = beats.get("beats", [])
    pos = beats.get("positions", [])
    bar_times = [t for t, p in zip(bt, pos) if p == 1] or [0.0]
    for s in sections:
        idx = min(range(len(bar_times)), key=lambda i: abs(bar_times[i] - s["start"]))
        sec_starts[idx] = s.get("name", s["label"])
    for i, bar in enumerate(bars):
        if i in sec_starts:
            if i % bars_per_line:
                y -= row_h
            if y < margin + 40:
                c.showPage()
                y = H - margin
            c.setFont("Helvetica-Bold", 10)
            c.setFillColor(HexColor("#b45309"))
            c.drawString(margin, y, f"[{sec_starts[i]}]")
            c.setFillColor(HexColor("#000000"))
            y -= 16
            col0 = i
        else:
            col0 = None
        col = (i - (col0 if col0 is not None else 0)) % bars_per_line
        if y < margin + 20:
            c.showPage()
            y = H - margin
        x = margin + col * cell_w
        c.setLineWidth(0.6)
        c.line(x, y - 6, x, y + 14)
        c.setFont("Helvetica-Bold", 11)
        nb = max(1, len(bar))
        for bi, name in enumerate(bar):
            if name:
                c.drawString(x + 4 + bi * (cell_w - 8) / nb, y, name)
        if col == bars_per_line - 1:
            c.line(x + cell_w, y - 6, x + cell_w, y + 14)
            y -= row_h
    c.setFont("Helvetica", 7)
    c.drawString(margin, 20, "Generated by ChordLab")
    c.save()
    return buf.getvalue()


def _diagram(c, x: float, y: float, size: float, shape: dict, name: str) -> None:
    frets = shape["frets"]
    n = len(frets)
    rows = 5
    sw = size / max(1, n - 1)
    fh = size / rows
    base = shape.get("base_fret") or 1
    c.setFont("Helvetica-Bold", 9)
    c.drawCentredString(x + size / 2, y + size + 14, name)
    c.setLineWidth(0.5)
    for i in range(n):
        c.line(x + i * sw, y, x + i * sw, y + size)
    for r in range(rows + 1):
        c.setLineWidth(2 if r == 0 and base == 1 else 0.5)
        c.line(x, y + size - r * fh, x + size, y + size - r * fh)
    if base > 1:
        c.setFont("Helvetica", 7)
        c.drawString(x - 12, y + size - fh * 0.7, f"{base}")
    c.setFont("Helvetica", 7)
    for i, f in enumerate(frets):
        sx = x + i * sw
        if f is None:
            c.drawCentredString(sx, y + size + 3, "x")
        elif f == 0:
            c.circle(sx, y + size + 5, 2, stroke=1, fill=0)
        else:
            r = f - base + 1
            c.circle(sx, y + size - (r - 0.5) * fh, 2.6, stroke=0, fill=1)


# ---------------------------------------------------------------- MIDI / MusicXML / tab
def chords_midi(chords: list[dict], bpm: float = 120.0, transpose: int = 0) -> bytes:
    import pretty_midi as pm
    midi = pm.PrettyMIDI(initial_tempo=bpm or 120.0)
    piano = pm.Instrument(program=0, name="Chords")
    bass = pm.Instrument(program=33, name="Bass")
    for s in chords:
        ch = Chord.parse(s["label"]).transpose(transpose)
        if ch.is_none:
            continue
        for iv in ch.intervals:
            pitch = 60 + ch.root + iv
            piano.notes.append(pm.Note(velocity=80, pitch=pitch - 12 if pitch > 76 else pitch,
                                       start=s["start"], end=s["end"]))
        bass.notes.append(pm.Note(velocity=90, pitch=36 + (ch.bass_pc or 0), start=s["start"], end=s["end"]))
    midi.instruments += [piano, bass]
    buf = io.BytesIO()
    midi.write(buf)
    return buf.getvalue()


def notes_tab(notes: list[dict], beats: dict, instrument: str = "guitar", tuning: str = "standard",
              min_pitch: int = 40, max_pitch: int = 88, melody_only: bool = False) -> tuple[list[dict], str]:
    sel = [n for n in notes if min_pitch <= n["pitch"] <= max_pitch]
    if melody_only:
        sel = _skyline(sel)
    tabbed = assign_frets(sel, instrument, tuning)
    txt = ascii_tab(tabbed, beats.get("beats", []), instrument, tuning, beats_per_bar=beats.get("beats_per_bar", 4))
    return tabbed, txt


def _skyline(notes: list[dict]) -> list[dict]:
    """Keep the highest note of each onset group (melody / lead line)."""
    from .theory.tab import group_notes
    return [max(g, key=lambda n: n["pitch"]) for g in group_notes(notes)]


def musicxml(notes: list[dict], beats: dict, title: str = "ChordLab") -> bytes:
    import music21 as m21
    bpm = beats.get("bpm") or 120.0
    spb = 60.0 / bpm
    s = m21.stream.Score()
    s.insert(0, m21.metadata.Metadata(title=title))
    part = m21.stream.Part()
    part.insert(0, m21.tempo.MetronomeMark(number=bpm))
    part.insert(0, m21.meter.TimeSignature(f"{beats.get('beats_per_bar', 4)}/4"))
    first = beats.get("downbeats", [0.0])[0] if beats.get("downbeats") else 0.0
    for n in notes:
        ql = max(0.25, round((n["end"] - n["start"]) / spb * 4) / 4)
        off = round((n["start"] - first) / spb * 4) / 4
        if off < 0:
            continue
        note = m21.note.Note(n["pitch"], quarterLength=ql)
        part.insert(off, note)
    s.insert(0, part)
    s = s.quantize((4,), processDurations=True)
    out = s.makeNotation()
    from music21.musicxml.m21ToXml import GeneralObjectExporter
    return GeneralObjectExporter(out).parse()


# ---------------------------------------------------------------- audio mix
def render_mix(song_dir: Path, stems: dict[str, float] | None, fmt: str = "mp3", semitones: float = 0.0,
               speed: float = 1.0) -> Path:
    """Mix chosen stems with gains, optional pitch/tempo (rubberband), encode to mp3/wav."""
    inputs: list[tuple[str, float]] = []
    if stems:
        for name, gain in stems.items():
            p = song_dir / "stems" / f"{name}.mp3"
            if p.exists() and gain > 0:
                inputs.append((str(p), gain))
    if not inputs:
        inputs = [(str(song_dir / "master.wav"), 1.0)]
    out = song_dir / "exports" / f"mix_{abs(hash((tuple(inputs), semitones, speed))) % 10**8}.{fmt}"
    out.parent.mkdir(exist_ok=True)
    if out.exists():
        return out
    args = ["ffmpeg", "-y", "-v", "error"]
    for p, _ in inputs:
        args += ["-i", p]
    chains = [f"[{i}:a]volume={g:.3f}[a{i}]" for i, (_, g) in enumerate(inputs)]
    mix = "".join(f"[a{i}]" for i in range(len(inputs))) + f"amix=inputs={len(inputs)}:normalize=0"
    post = []
    if abs(semitones) > 1e-3 or abs(speed - 1) > 1e-3:
        post.append(f"rubberband=tempo={speed:.4f}:pitch={2 ** (semitones / 12):.6f}:pitchq=quality")
    post.append("alimiter=limit=0.98")
    graph = ";".join(chains) + ";" + mix + "," + ",".join(post) + "[out]"
    args += ["-filter_complex", graph, "-map", "[out]"]
    args += ["-c:a", "libmp3lame", "-b:a", "256k"] if fmt == "mp3" else ["-c:a", "pcm_s16le"]
    args.append(str(out))
    r = subprocess.run(args, capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(r.stderr.strip()[-300:])
    return out


# ---------------------------------------------------------------- ChordPro (chord sheet)
def chordpro(title: str, artist: str, analysis: dict, bars_per_line: int = 4) -> dict:
    """ChordPro text from lyrics (chords placed on the words they land on) or, without lyrics,
    a bar chart of chord-only lines. Section labels become {c: ...} directives."""
    from .analysis.lyrics import align_chords
    from .theory.key import key_uses_flats
    kd = analysis.get("key") or {}
    flats = key_uses_flats(kd["root"], kd["mode"]) if "root" in kd else False
    key = ""
    if "root" in kd:
        key = note_name(kd["root"], flats) + ("m" if kd["mode"] == "minor" else "")
    chords = [c for c in analysis.get("chords") or []]
    name = lambda lab: Chord.parse(lab).display(flats)  # noqa: E731
    sections = list(analysis.get("sections") or [])
    out = [f"{{title: {title}}}"]
    if artist:
        out.append(f"{{artist: {artist}}}")
    if key:
        out.append(f"{{key: {key}}}")
    out.append("")

    def section_before(t: float) -> list[str]:
        lines = []
        while sections and sections[0]["start"] <= t + 0.5:
            sec = sections.pop(0)
            lines += ["", f"{{c: {sec.get('name', sec['label'])}}}"]
        return lines

    lyr = (analysis.get("lyrics") or {}).get("lines")
    if lyr:
        aligned = align_chords(lyr, chords)
        prev_end = 0.0
        for line in aligned:
            # instrumental gap with chord changes between lyric lines -> chord-only line
            gap = [c for c in chords if prev_end <= c["start"] < line["start"] - 0.5 and c["label"] != "N"]
            if gap and line["start"] - prev_end > 4:
                out += section_before(gap[0]["start"])
                out.append(" ".join(f"[{name(c['label'])}]" for c in _dedupe(gap)))
            out += section_before(line["start"])
            words = []
            for w in line["words"]:
                tag = "".join(f"[{name(c)}]" for c in _dedupe_labels(w["chords"]))
                words.append(tag + w["word"])
            out.append(" ".join(words))
            prev_end = line["end"]
        tail = [c for c in chords if c["start"] >= prev_end and c["label"] != "N"]
        if tail:
            out.append(" ".join(f"[{name(c['label'])}]" for c in _dedupe(tail)))
    else:
        bars = chords_per_bar(prepare_chords(chords, flats=flats), analysis.get("beats") or {})
        bt = analysis.get("beats") or {}
        bar_times = [t for t, p in zip(bt.get("beats", []), bt.get("positions", [])) if p == 1]
        line: list[str] = []
        for i, bar in enumerate(bars):
            t = bar_times[i] if i < len(bar_times) else 0
            sec = section_before(t)
            if sec and line:
                out.append(" ".join(line))
                line = []
            out += sec
            names = [n for n in bar if n and n != "N.C."]
            line.append(" ".join(f"[{n}]" for n in names) if names else "[%]")
            if len(line) >= bars_per_line:
                out.append(" | ".join(line).replace("[%]", "%"))
                line = []
        if line:
            out.append(" | ".join(line).replace("[%]", "%"))
    return {"text": "\n".join(out).replace("\n\n\n", "\n\n"), "key": key}


def _dedupe(segs: list[dict]) -> list[dict]:
    out: list[dict] = []
    for s in segs:
        if not out or out[-1]["label"] != s["label"]:
            out.append(s)
    return out


def _dedupe_labels(labels: list[str]) -> list[str]:
    out: list[str] = []
    for lab in labels:
        if not out or out[-1] != lab:
            out.append(lab)
    return out
