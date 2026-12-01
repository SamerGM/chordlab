"""Roman-numeral / functional harmony analysis and scale suggestions."""
from __future__ import annotations

from .chords import Chord

MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11]
MINOR_SCALE = [0, 2, 3, 5, 7, 8, 10]  # natural minor
NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII"]

MAJOR_DIATONIC = {0: "maj", 2: "min", 4: "min", 5: "maj", 7: "maj", 9: "min", 11: "dim"}
MINOR_DIATONIC = {0: "min", 2: "dim", 3: "maj", 5: "min", 7: "min", 8: "maj", 10: "maj"}

MAJOR_MODES = {0: "Ionian (major)", 2: "Dorian", 4: "Phrygian", 5: "Lydian", 7: "Mixolydian", 9: "Aeolian (natural minor)", 11: "Locrian"}
MINOR_MODES = {0: "Aeolian (natural minor)", 2: "Locrian", 3: "Ionian (major)", 5: "Dorian", 7: "Phrygian", 8: "Lydian", 10: "Mixolydian"}

FUNCTION_MAJOR = {0: "T", 4: "T", 9: "T", 2: "S", 5: "S", 7: "D", 11: "D"}
FUNCTION_MINOR = {0: "T", 3: "T", 8: "S", 2: "S", 5: "S", 7: "D", 10: "D"}

_TRIAD = {"maj": "maj", "dom": "maj", "min": "min", "dim": "dim", "aug": "aug", "sus": "sus", "pow": "maj"}


def _triad(ch: Chord) -> str:
    if ch.quality in ("hdim7", "dim7", "dim"):
        return "dim"
    return _TRIAD[ch.family]


def _degree_numeral(interval: int, scale: list[int]) -> tuple[str, str]:
    """Return (accidental, numeral) for an interval from the tonic."""
    if interval in scale:
        return "", NUMERALS[scale.index(interval)]
    if (interval + 1) % 12 in scale:
        return "b", NUMERALS[scale.index((interval + 1) % 12)]
    return "#", NUMERALS[scale.index((interval - 1) % 12)]


def _suffix(ch: Chord) -> str:
    q = ch.quality
    return {"7": "7", "maj7": "maj7", "min7": "7", "hdim7": "ø7", "dim7": "°7", "dim": "°", "aug": "+",
            "maj6": "6", "min6": "6", "9": "9", "min9": "9", "maj9": "maj9", "11": "11", "min11": "11",
            "13": "13", "sus2": "sus2", "sus4": "sus4", "7sus4": "7sus4", "add9": "add9", "madd9": "add9",
            "minmaj7": "(maj7)", "aug7": "+7", "69": "6/9", "m69": "6/9", "7b9": "7b9", "7#9": "7#9"}.get(q, "")


def roman(ch: Chord, key_root: int, mode: str) -> dict:
    if ch.is_none:
        return {"numeral": "–", "function": None, "diatonic": None, "note": None, "scale": None}
    iv = (ch.root - key_root) % 12
    scale = MAJOR_SCALE if mode == "major" else MINOR_SCALE
    diat = MAJOR_DIATONIC if mode == "major" else MINOR_DIATONIC
    triad = _triad(ch)
    acc, num = _degree_numeral(iv, scale)
    num = num.lower() if triad in ("min", "dim") else num
    numeral = acc + num + _suffix(ch)
    if ch.bass is not None:
        numeral += "/" + _bass_figure(ch)
    is_diatonic = diat.get(iv) == triad or (triad == "sus" and iv in diat)
    # minor-key harmonic-minor dominant (V / V7) counts as diatonic
    if mode == "minor" and iv == 7 and triad == "maj":
        is_diatonic = True
    if mode == "minor" and iv == 11 and triad == "dim":
        is_diatonic = True
    note = None
    func = (FUNCTION_MAJOR if mode == "major" else FUNCTION_MINOR).get(iv) if is_diatonic else None
    if not is_diatonic:
        target = (iv - 7) % 12  # chord a fifth below
        if ch.family in ("dom", "maj") and target in diat and target != 0 and triad == "maj":
            tacc, tnum = _degree_numeral(target, scale)
            tnum = tnum.lower() if diat[target] in ("min", "dim") else tnum
            numeral = ("V7" if ch.family == "dom" else "V") + "/" + tacc + tnum
            note = "secondary dominant"
            func = "D"
        else:
            other_diat = MINOR_DIATONIC if mode == "major" else MAJOR_DIATONIC
            if other_diat.get(iv) == triad:
                note = f"borrowed from parallel {'minor' if mode == 'major' else 'major'}"
                func = (FUNCTION_MINOR if mode == "major" else FUNCTION_MAJOR).get(iv)
            elif iv == 1 and triad == "maj":
                note = "Neapolitan"
                func = "S"
            else:
                note = "chromatic"
    return {"numeral": numeral, "function": func, "diatonic": is_diatonic, "note": note,
            "scale": scale_suggestion(ch, iv, mode, is_diatonic)}


def _bass_figure(ch: Chord) -> str:
    iv = (ch.bass - ch.root) % 12
    return {3: "3", 4: "3", 7: "5", 10: "7", 11: "7", 6: "5"}.get(iv, str(iv))


def scale_suggestion(ch: Chord, iv: int, mode: str, diatonic: bool) -> str:
    q = ch.quality
    if q in ("7b9", "7#9", "7b13", "aug7"):
        return "Altered / half-whole diminished"
    if q == "7#11":
        return "Lydian dominant"
    if q == "dim7":
        return "Whole-half diminished"
    if q == "hdim7":
        return "Locrian (or Locrian #2)"
    if diatonic:
        modes = MAJOR_MODES if mode == "major" else MINOR_MODES
        if mode == "minor" and iv == 7 and ch.family in ("maj", "dom"):
            return "Phrygian dominant (harmonic minor mode 5)"
        m = modes.get(iv)
        if m:
            pent = "major pentatonic" if _triad(ch) == "maj" else "minor pentatonic"
            return f"{m}; {pent}"
    if ch.family == "dom":
        return "Mixolydian; blues scale"
    if ch.family == "min":
        return "Dorian; minor pentatonic"
    if ch.family == "maj":
        return "Lydian; major pentatonic"
    return "Chord tones / arpeggio"


def analyze_progression(segments: list[dict], key: dict, key_regions: list[dict] | None = None) -> list[dict]:
    out = []
    for s in segments:
        k = key
        if key_regions:
            mid = (s["start"] + s["end"]) / 2
            for r in key_regions:
                if r["start"] <= mid < r["end"]:
                    k = r
                    break
        info = roman(Chord.parse(s["label"]), k["root"], k["mode"])
        out.append({"start": s["start"], "end": s["end"], "label": s["label"], "key": k["name"], **info})
    return out


def common_progressions(analysis: list[dict]) -> list[dict]:
    """Find repeated 4-chord roman-numeral loops."""
    nums = [a["numeral"] for a in analysis if a["numeral"] != "–"]
    counts: dict[tuple, int] = {}
    for i in range(len(nums) - 3):
        t = tuple(nums[i:i + 4])
        counts[t] = counts.get(t, 0) + 1
    top = sorted(counts.items(), key=lambda kv: -kv[1])[:5]
    return [{"progression": " – ".join(t), "count": c} for t, c in top if c > 1]
