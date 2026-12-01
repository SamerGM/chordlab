"""Note-level transcription -> playable tablature (dynamic programming over fret positions)."""
from __future__ import annotations

import itertools

from .shapes import tuning_notes


def _positions(pitch: int, open_notes: list[int], max_fret: int, capo: int) -> list[tuple[int, int]]:
    out = []
    for s, base in enumerate(open_notes):
        f = pitch - base - capo
        if 0 <= f <= max_fret:
            out.append((s, f))
    return out


def group_notes(notes: list[dict], tol: float = 0.035) -> list[list[dict]]:
    notes = sorted(notes, key=lambda n: (n["start"], n["pitch"]))
    groups: list[list[dict]] = []
    for n in notes:
        if groups and n["start"] - groups[-1][0]["start"] <= tol:
            groups[-1].append(n)
        else:
            groups.append([n])
    return groups


def assign_frets(notes: list[dict], instrument: str = "guitar", tuning: str = "standard",
                 capo: int = 0, max_fret: int = 17, hand_span: int = 3) -> list[dict]:
    """Viterbi over (fingering, hand position).

    The fretting hand covers ``hand_span + 1`` frets from its index-finger position. Moving the hand
    costs the distance moved; open strings are free; high positions cost a little more.
    """
    open_notes = tuning_notes(instrument, tuning)
    groups = [g[: len(open_notes)] for g in group_notes(notes)]
    # state: (combo, hand_pos) ; layer entries: (combo, hand, cost, backpointer)
    prev: list[tuple[tuple, int | None, float]] = [((), None, 0.0)]  # hand starts anywhere
    lattice: list[list[tuple[tuple, int | None, float, int]]] = []
    for g in groups:
        cands = [_positions(n["pitch"], open_notes, max_fret, capo) for n in g]
        layer: list[tuple[tuple, int | None, float, int]] = []
        for combo in itertools.islice(itertools.product(*cands), 400):
            strings = [s for s, _ in combo]
            if len(set(strings)) != len(strings):
                continue
            fretted = [f for _, f in combo if f > 0]
            lo_need = (max(fretted) - hand_span) if fretted else 1
            hi_need = min(fretted) if fretted else max_fret
            if fretted and lo_need > hi_need:
                continue  # wider than the hand can reach
            best = (float("inf"), 0, 1)
            for pi, (_, ph, pcost) in enumerate(prev):
                if ph is None:
                    hand = max(1, lo_need) if fretted else None
                    move = 0
                else:
                    hand = min(max(ph, max(1, lo_need)), max(1, hi_need)) if fretted else ph
                    move = abs(hand - ph)
                cost = pcost + move * 1.0 + (0.6 if move else 0) + (hand or 0) * 0.05 + len(fretted) * 0.02
                if cost < best[0]:
                    best = (cost, pi, hand)
            layer.append((combo, best[2], best[0], best[1]))
        if not layer:
            layer = [((), prev[0][1] if prev else 1, prev[0][2] if prev else 0.0, 0)]
        # keep the cheapest state per (combo) to bound the search
        lattice.append(layer)
        prev = [(c, h, cost) for c, h, cost, _ in layer]
    result: list[tuple] = []
    if lattice:
        idx = min(range(len(lattice[-1])), key=lambda i: lattice[-1][i][2])
        for layer in reversed(lattice):
            combo, _, _, bp = layer[idx]
            result.append(combo)
            idx = bp
        result.reverse()
    out = []
    for g, combo in zip(groups, result):
        for n, pos in zip(g, combo):
            out.append({**n, "string": pos[0], "fret": pos[1]})
    return out


def ascii_tab(tabbed: list[dict], beats: list[float], instrument: str = "guitar", tuning: str = "standard",
              subdivisions: int = 4, beats_per_bar: int = 4, bars_per_line: int = 4) -> str:
    """Render quantised ASCII tab (16th-note grid by default)."""
    open_notes = tuning_notes(instrument, tuning)
    names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
    labels = [names[n % 12] for n in open_notes]
    if len(beats) < 2:
        return ""
    # build grid times
    grid: list[float] = []
    for a, b in zip(beats[:-1], beats[1:]):
        for k in range(subdivisions):
            grid.append(a + (b - a) * k / subdivisions)
    cols: list[dict[int, int]] = [dict() for _ in grid]
    import bisect
    for n in tabbed:
        i = bisect.bisect_left(grid, n["start"])
        if i >= len(grid):
            continue
        if i > 0 and abs(grid[i - 1] - n["start"]) < abs(grid[i] - n["start"]):
            i -= 1
        cols[i][n["string"]] = n["fret"]
    per_bar = subdivisions * beats_per_bar
    lines_out = []
    for line_start in range(0, len(cols), per_bar * bars_per_line):
        chunk = cols[line_start: line_start + per_bar * bars_per_line]
        if not any(chunk):
            continue
        rows = []
        for s in reversed(range(len(open_notes))):
            row = labels[s].ljust(2) + "|"
            for ci, col in enumerate(chunk):
                cell = str(col[s]) if s in col else "-"
                row += cell.ljust(2, "-") if len(cell) == 1 else cell
                if (ci + 1) % per_bar == 0:
                    row += "|"
            rows.append(row)
        lines_out.append("\n".join(rows))
    return "\n\n".join(lines_out)
