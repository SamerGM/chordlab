"""Canonical chord symbols.

Internal label format (mir_eval-like, bass as a note name):  ``C:maj7``, ``A:min7/G``, ``N`` (no chord).
Display format: ``Cmaj7``, ``Am7/G``.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

SHARP_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
FLAT_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]
FLAT_KEYS = {"F", "Bb", "Eb", "Ab", "Db", "Gb", "Cb", "D:min", "G:min", "C:min", "F:min", "Bb:min", "Eb:min"}

_NOTE_RE = re.compile(r"^([A-Ga-g])([#b♯♭]*)")
_LETTER_PC = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}

# quality -> (intervals in semitones from root, display suffix, family)
# family is used for simplification: maj, min, dom, dim, aug, sus, pow
QUALITIES: dict[str, tuple[tuple[int, ...], str, str]] = {
    "maj": ((0, 4, 7), "", "maj"),
    "min": ((0, 3, 7), "m", "min"),
    "dim": ((0, 3, 6), "dim", "dim"),
    "aug": ((0, 4, 8), "aug", "aug"),
    "sus2": ((0, 2, 7), "sus2", "sus"),
    "sus4": ((0, 5, 7), "sus4", "sus"),
    "5": ((0, 7), "5", "pow"),
    "maj6": ((0, 4, 7, 9), "6", "maj"),
    "min6": ((0, 3, 7, 9), "m6", "min"),
    "7": ((0, 4, 7, 10), "7", "dom"),
    "maj7": ((0, 4, 7, 11), "maj7", "maj"),
    "min7": ((0, 3, 7, 10), "m7", "min"),
    "minmaj7": ((0, 3, 7, 11), "m(maj7)", "min"),
    "dim7": ((0, 3, 6, 9), "dim7", "dim"),
    "hdim7": ((0, 3, 6, 10), "m7b5", "dim"),
    "aug7": ((0, 4, 8, 10), "7#5", "aug"),
    "7sus4": ((0, 5, 7, 10), "7sus4", "sus"),
    "add9": ((0, 2, 4, 7), "add9", "maj"),
    "madd9": ((0, 2, 3, 7), "m(add9)", "min"),
    "add11": ((0, 4, 5, 7), "add11", "maj"),
    "69": ((0, 2, 4, 7, 9), "6/9", "maj"),
    "m69": ((0, 2, 3, 7, 9), "m6/9", "min"),
    "9": ((0, 2, 4, 7, 10), "9", "dom"),
    "maj9": ((0, 2, 4, 7, 11), "maj9", "maj"),
    "min9": ((0, 2, 3, 7, 10), "m9", "min"),
    "11": ((0, 2, 4, 5, 7, 10), "11", "dom"),
    "min11": ((0, 2, 3, 5, 7, 10), "m11", "min"),
    "13": ((0, 2, 4, 7, 9, 10), "13", "dom"),
    "maj13": ((0, 2, 4, 7, 9, 11), "maj13", "maj"),
    "min13": ((0, 2, 3, 7, 9, 10), "m13", "min"),
    "7b9": ((0, 1, 4, 7, 10), "7b9", "dom"),
    "7#9": ((0, 3, 4, 7, 10), "7#9", "dom"),
    "7#11": ((0, 4, 6, 7, 10), "7#11", "dom"),
    "7b13": ((0, 4, 7, 8, 10), "7b13", "dom"),
    "maj7#11": ((0, 4, 6, 7, 11), "maj7#11", "maj"),
    "9sus4": ((0, 2, 5, 7, 10), "9sus4", "sus"),
}

# Display-suffix aliases accepted by the parser (lowercase handled separately)
_SUFFIX_ALIASES: dict[str, str] = {
    "": "maj", "M": "maj", "maj": "maj", "major": "maj",
    "m": "min", "min": "min", "-": "min", "minor": "min",
    "dim": "dim", "°": "dim", "o": "dim",
    "aug": "aug", "+": "aug",
    "sus": "sus4", "sus2": "sus2", "sus4": "sus4", "5": "5",
    "6": "maj6", "maj6": "maj6", "m6": "min6", "min6": "min6",
    "7": "7", "dom7": "7", "maj7": "maj7", "M7": "maj7", "Δ": "maj7", "Δ7": "maj7",
    "m7": "min7", "min7": "min7", "-7": "min7",
    "m(maj7)": "minmaj7", "mmaj7": "minmaj7", "minmaj7": "minmaj7", "mM7": "minmaj7",
    "dim7": "dim7", "°7": "dim7", "o7": "dim7",
    "m7b5": "hdim7", "hdim7": "hdim7", "ø": "hdim7", "ø7": "hdim7", "min7b5": "hdim7",
    "7#5": "aug7", "aug7": "aug7", "+7": "aug7",
    "7sus4": "7sus4", "7sus": "7sus4",
    "add9": "add9", "add2": "add9", "m(add9)": "madd9", "madd9": "madd9",
    "add11": "add11", "add4": "add11",
    "6/9": "69", "69": "69", "m6/9": "m69", "m69": "m69",
    "9": "9", "maj9": "maj9", "M9": "maj9", "m9": "min9", "min9": "min9",
    "11": "11", "m11": "min11", "min11": "min11",
    "13": "13", "maj13": "maj13", "M13": "maj13", "m13": "min13", "min13": "min13",
    "7b9": "7b9", "7#9": "7#9", "7#11": "7#11", "7b13": "7b13",
    "maj7#11": "maj7#11", "9sus4": "9sus4", "9sus": "9sus4",
}


def note_pc(name: str) -> int:
    m = _NOTE_RE.match(name.strip())
    if not m:
        raise ValueError(f"bad note: {name!r}")
    pc = _LETTER_PC[m.group(1).upper()]
    for acc in m.group(2):
        pc += 1 if acc in "#♯" else -1
    return pc % 12


def note_name(pc: int, flats: bool = False) -> str:
    return (FLAT_NAMES if flats else SHARP_NAMES)[pc % 12]


@dataclass(frozen=True)
class Chord:
    root: int | None  # None => no chord
    quality: str = "maj"
    bass: int | None = None  # pitch class of bass if slash chord
    flats: bool = field(default=False, compare=False)

    # ---------- constructors ----------
    @staticmethod
    def parse(label: str) -> "Chord":
        """Parse an internal (``A:min7/G``) or display (``Am7/G``) label."""
        s = (label or "").strip()
        if s in ("", "N", "N.C.", "NC", "X"):
            return Chord(None)
        flats = "b" in s[1:3] or "♭" in s
        bass = None
        if "/" in s:
            head, tail = s.rsplit("/", 1)
            if ":" in s and re.fullmatch(r"[b#]*\d+", tail):
                # mir_eval scale-degree bass (e.g. C:maj/3, E:min/b3)
                s = head
                bass = ("degree", tail)  # resolved below
            elif tail and tail[0].upper() in "ABCDEFG":
                # "6/9" is a quality, not a slash chord, so only letters count as bass notes
                s = head
                bass = note_pc(tail)
        m = _NOTE_RE.match(s)
        if not m:
            raise ValueError(f"bad chord: {label!r}")
        root = note_pc(m.group(0))
        rest = s[m.end():]
        if rest.startswith(":"):
            q = rest[1:]
            if q.startswith("(") or q == "":
                q = "maj"
            if q not in QUALITIES:
                q = _SUFFIX_ALIASES.get(q, None) or _match_suffix(q)
        else:
            q = _SUFFIX_ALIASES.get(rest) or _match_suffix(rest)
        if isinstance(bass, tuple):
            bass = (root + _degree_to_semitones(bass[1])) % 12
        if bass is not None and bass == root:
            bass = None
        return Chord(root, q, bass, flats)

    # ---------- properties ----------
    @property
    def is_none(self) -> bool:
        return self.root is None

    @property
    def intervals(self) -> tuple[int, ...]:
        return QUALITIES[self.quality][0] if self.root is not None else ()

    @property
    def family(self) -> str:
        return QUALITIES[self.quality][2] if self.root is not None else "none"

    @property
    def pitch_classes(self) -> list[int]:
        if self.root is None:
            return []
        pcs = [(self.root + i) % 12 for i in self.intervals]
        if self.bass is not None and self.bass not in pcs:
            pcs.append(self.bass)
        return pcs

    @property
    def bass_pc(self) -> int | None:
        return self.bass if self.bass is not None else self.root

    def label(self) -> str:
        if self.root is None:
            return "N"
        s = f"{note_name(self.root, self.flats)}:{self.quality}"
        if self.bass is not None:
            s += "/" + note_name(self.bass, self.flats)
        return s

    def display(self, flats: bool | None = None) -> str:
        if self.root is None:
            return "N.C."
        f = self.flats if flats is None else flats
        s = note_name(self.root, f) + QUALITIES[self.quality][1]
        if self.bass is not None:
            s += "/" + note_name(self.bass, f)
        return s

    def mir_eval_label(self) -> str:
        """Label understood by mir_eval (bass as scale degree)."""
        if self.root is None:
            return "N"
        q = self.quality
        mq = {"69": "maj6(9)", "m69": "min6(9)", "add9": "maj(9)", "madd9": "min(9)",
              "add11": "maj(11)", "7sus4": "sus4(b7)", "aug7": "aug(b7)", "9sus4": "sus4(b7,9)",
              "7b9": "7(b9)", "7#9": "7(#9)", "7#11": "7(#11)", "7b13": "7(b13)",
              "maj7#11": "maj7(#11)", "5": "(1,5)"}.get(q, q)
        s = f"{SHARP_NAMES[self.root]}:{mq}"
        if self.bass is not None:
            iv = (self.bass - self.root) % 12
            s += "/" + _SEMITONE_DEGREE[iv]
        return s

    # ---------- operations ----------
    def transpose(self, semitones: int, flats: bool | None = None) -> "Chord":
        if self.root is None:
            return self
        return Chord((self.root + semitones) % 12, self.quality,
                     None if self.bass is None else (self.bass + semitones) % 12,
                     self.flats if flats is None else flats)

    def with_quality(self, quality: str) -> "Chord":
        return Chord(self.root, quality, self.bass, self.flats)

    def without_bass(self) -> "Chord":
        return Chord(self.root, self.quality, None, self.flats)


_SEMITONE_DEGREE = ["1", "b2", "2", "b3", "3", "4", "b5", "5", "b6", "6", "b7", "7"]


def _degree_to_semitones(deg: str) -> int:
    base = {"1": 0, "2": 2, "3": 4, "4": 5, "5": 7, "6": 9, "7": 11, "9": 2, "11": 5, "13": 9}
    acc = 0
    while deg and deg[0] in "b#":
        acc += -1 if deg[0] == "b" else 1
        deg = deg[1:]
    return base.get(deg, 0) + acc


def _match_suffix(rest: str) -> str:
    if rest in _SUFFIX_ALIASES:
        return _SUFFIX_ALIASES[rest]
    low = rest.replace(" ", "")
    for k in sorted(_SUFFIX_ALIASES, key=len, reverse=True):
        if k and low == k:
            return _SUFFIX_ALIASES[k]
    raise ValueError(f"unknown chord quality: {rest!r}")


def display(label: str, flats: bool | None = None) -> str:
    return Chord.parse(label).display(flats)


def transpose_label(label: str, semitones: int, flats: bool | None = None) -> str:
    return Chord.parse(label).transpose(semitones, flats).label()


def key_prefers_flats(key_root: int, mode: str) -> bool:
    name = FLAT_NAMES[key_root] if mode == "major" else FLAT_NAMES[key_root] + ":min"
    if mode == "major":
        return FLAT_NAMES[key_root] in {"F", "Bb", "Eb", "Ab", "Db", "Gb"}
    return name in FLAT_KEYS


def all_qualities() -> list[str]:
    return list(QUALITIES)
