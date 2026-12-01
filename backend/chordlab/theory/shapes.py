"""Chord shape generation and difficulty ranking for fretted instruments + piano voicings.

Shapes are generated, not stored: every chord x tuning x position is enumerated, filtered for
playability and ranked. This covers any tuning (including custom ones) with no library to maintain.
"""
from __future__ import annotations

import itertools
from functools import lru_cache

from .chords import Chord, note_pc

# tunings: low string -> high string, as MIDI note numbers
INSTRUMENTS: dict[str, dict] = {
    "guitar": {"frets": 15, "tunings": {
        "standard": "E2 A2 D3 G3 B3 E4", "drop_d": "D2 A2 D3 G3 B3 E4", "dadgad": "D2 A2 D3 G3 A3 D4",
        "open_g": "D2 G2 D3 G3 B3 D4", "open_d": "D2 A2 D3 F#3 A3 D4", "half_step_down": "D#2 G#2 C#3 F#3 A#3 D#4",
        "open_e": "E2 B2 E3 G#3 B3 E4", "drop_c": "C2 G2 C3 F3 A3 D4"}},
    "bass": {"frets": 20, "tunings": {"standard": "E1 A1 D2 G2", "drop_d": "D1 A1 D2 G2", "five_string": "B0 E1 A1 D2 G2"}},
    "ukulele": {"frets": 12, "tunings": {"standard": "G4 C4 E4 A4", "low_g": "G3 C4 E4 A4", "baritone": "D3 G3 B3 E4", "d_tuning": "A4 D4 F#4 B4"}},
    "mandolin": {"frets": 15, "tunings": {"standard": "G3 D4 A4 E5"}},
    "banjo": {"frets": 15, "tunings": {"open_g": "G4 D3 G3 B3 D4", "double_c": "G4 C3 G3 C4 D4", "open_d": "F#4 D3 F#3 A3 D4"}},
}
# Banjo's 5th (short) string is listed first and only played open.
SHORT_STRING = {"banjo": 0}

MAX_SPAN = {"guitar": 4, "bass": 4, "ukulele": 4, "mandolin": 5, "banjo": 4}


def parse_note(n: str) -> int:
    n = n.strip()
    i = len(n) - 1
    while i > 0 and (n[i].isdigit() or n[i] == "-"):
        i -= 1
    name, octv = n[:i + 1], int(n[i + 1:])
    return 12 * (octv + 1) + note_pc(name)


def tuning_notes(instrument: str, tuning: str) -> list[int]:
    t = INSTRUMENTS[instrument]["tunings"].get(tuning, tuning)
    return [parse_note(x) for x in t.replace(",", " ").split()]


def list_tunings() -> dict:
    """{instrument: {tuning_name: "E2 A2 D3 G3 B3 E4"}} (low string first)."""
    return {k: dict(v["tunings"]) for k, v in INSTRUMENTS.items()}


def _difficulty(frets: list[int | None], instrument: str) -> tuple[float, dict]:
    played = [f for f in frets if f is not None]
    fretted = [f for f in played if f > 0]
    muted_inner = 0
    first = next((i for i, f in enumerate(frets) if f is not None), 0)
    last = max((i for i, f in enumerate(frets) if f is not None), default=0)
    for i in range(first, last + 1):
        if frets[i] is None:
            muted_inner += 1
    if not fretted:
        return 0.5 + muted_inner * 4 - len(played) * 0.5, {"fingers": 0, "barre": None, "base_fret": 1}
    lo, hi = min(fretted), max(fretted)
    span = hi - lo
    # barre: lowest fret used on 2+ strings with no open string between them
    barre = None
    idx_lo = [i for i, f in enumerate(frets) if f == lo]
    if len(idx_lo) >= 2:
        a, b = idx_lo[0], idx_lo[-1]
        if all(frets[i] is not None and frets[i] >= lo for i in range(a, b + 1)):
            barre = {"fret": lo, "from": a, "to": b}
    fingers = len(fretted) - (len(idx_lo) - 1 if barre else 0)
    muted_treble = len(frets) - 1 - last
    score = span * 1.6 + fingers * 1.0 + (3.0 if barre else 0) + (lo - 1) * 0.25 + muted_inner * 4.0
    score += muted_treble * 2.2 - len(played) * 0.5
    opens = sum(1 for f in played if f == 0)
    score -= opens * 0.3
    if opens and hi > 5:
        score += (hi - 5) * 0.7  # open strings far from the fretting hand are awkward
    if fingers > 4:
        score += 10
    return round(score, 2), {"fingers": fingers, "barre": barre, "base_fret": lo if hi > 4 else 1}


@lru_cache(maxsize=4096)
def _shapes_cached(label: str, instrument: str, tuning: str, capo: int, limit: int) -> tuple:
    chord = Chord.parse(label)
    if chord.is_none:
        return ()
    if instrument == "piano":
        return (piano_voicing(chord),)
    open_notes = tuning_notes(instrument, tuning)
    n = len(open_notes)
    required = set(chord.pitch_classes)
    root_pc = chord.root
    bass_pc = chord.bass_pc
    # Allow omitting the 5th of larger chords; allow omitting 9th/11th of big extended chords
    optional = set()
    if len(required) >= 4:
        optional.add((root_pc + 7) % 12)
    if len(required) >= 6:
        optional.add((root_pc + 5) % 12)
    must = required - optional
    max_fret = INSTRUMENTS[instrument]["frets"]
    span_max = MAX_SPAN[instrument]
    short = SHORT_STRING.get(instrument)
    min_strings = {"guitar": 4, "bass": 2, "ukulele": 3, "mandolin": 3, "banjo": 4}[instrument]
    if instrument == "bass":
        must = {root_pc, (root_pc + 7) % 12} & required or {root_pc}
    results: dict[tuple, dict] = {}
    for start in range(0, max_fret - span_max + 1):
        options = []
        for si, base in enumerate(open_notes):
            opts: list[int | None] = [None]
            if (base + capo) % 12 in required:
                opts.append(0)
            if si != short:
                for f in range(max(1, start), start + span_max):
                    if (base + capo + f) % 12 in required:
                        opts.append(f)
            options.append(opts)
        for combo in itertools.product(*options):
            played = [(i, f) for i, f in enumerate(combo) if f is not None]
            if len(played) < min(min_strings, n):
                continue
            pcs = {(open_notes[i] + capo + f) % 12 for i, f in played}
            if not must <= pcs:
                continue
            # lowest sounding note must be the bass
            lowest = min(open_notes[i] + capo + f for i, f in played if i != short)
            if lowest % 12 != bass_pc and instrument != "ukulele" and instrument != "banjo":
                continue
            # muted strings only on the bass side for guitar (plus at most one inner mute)
            frets = list(combo)
            fretted = [f for f in frets if f]
            if fretted and max(fretted) - min(fretted) >= span_max:
                continue
            key = tuple(frets)
            if key in results:
                continue
            score, meta = _difficulty(frets, instrument)
            if meta["fingers"] > 4:
                continue
            notes = [open_notes[i] + capo + f if f is not None else None for i, f in enumerate(frets)]
            results[key] = {"frets": frets, "notes": notes, "difficulty": score, **meta}
    ranked = sorted(results.values(), key=lambda r: (r["difficulty"], -sum(1 for f in r["frets"] if f is not None)))
    return tuple(ranked[:limit])


def shapes_for(label: str, instrument: str = "guitar", tuning: str = "standard", capo: int = 0, limit: int = 12) -> list[dict]:
    if instrument not in INSTRUMENTS and instrument != "piano":
        raise ValueError(f"unknown instrument {instrument}")
    out = [dict(s) for s in _shapes_cached(label, instrument, tuning, capo, limit)]
    for i, s in enumerate(out):
        s["rank"] = i + 1
        s["level"] = "easy" if s["difficulty"] < 6 else ("medium" if s["difficulty"] < 11 else "hard")
    return out


def piano_voicing(chord: Chord) -> dict:
    # close voicing starting from the root in octave 4, bass note an octave below
    base = 60 + chord.root
    notes = sorted({base + i for i in chord.intervals})
    bass = 48 + (chord.bass_pc if chord.bass_pc is not None else chord.root)
    if bass >= base:
        bass -= 12
    return {"frets": None, "notes": [bass] + notes, "difficulty": 1.0 + 0.3 * len(notes),
            "fingers": len(notes), "barre": None, "base_fret": None, "left_hand": bass, "right_hand": notes}


def best_shape_difficulty(label: str, instrument: str, tuning: str, capo: int, max_base_fret: int = 5) -> float:
    shapes = shapes_for(label, instrument, tuning, capo, limit=20)
    best = [s["difficulty"] for s in shapes if (s["base_fret"] or 1) <= max_base_fret]
    return min(best) if best else 20.0
