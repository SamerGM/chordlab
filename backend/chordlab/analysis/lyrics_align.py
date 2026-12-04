"""Put detected chords on lyrics the user supplies.

The user's text is the source of truth for words and line breaks; the audio supplies timing:
1. Normalise both word lists (Arabic diacritics/letter variants, case, punctuation).
2. Align the user's words to the transcribed (Whisper) words with a sequence matcher (exact + fuzzy).
3. Matched words take the transcribed timestamps; unmatched words are interpolated between neighbours.
4. Each chord change goes on the first word sung at or after it (chords between lines open the next line).

Without a transcription, lines are spread over the part of the song where chords play ("estimated").
"""
from __future__ import annotations

import difflib
import re
import unicodedata

from ..theory.chords import Chord

_AR_DIACRITICS = re.compile(r"[ؐ-ًؚ-ٰٟۖ-ۭـ]")  # tashkeel + tatweel
_AR_MAP = str.maketrans({"أ": "ا", "إ": "ا", "آ": "ا", "ٱ": "ا", "ى": "ي", "ة": "ه", "ؤ": "و", "ئ": "ي"})
_PUNCT = re.compile(r"[^\w]+", re.UNICODE)
SECTION_RE = re.compile(r"^\s*[\[\(]?\s*((verse|chorus|bridge|pre-?chorus|intro|outro|interlude|refrain|"
                        r"القرار|المذهب|العدد|الكوبليه|اللازمة|مقطع|كورس)[^\]\)]*)[\]\)]?\s*:?\s*$", re.I)


def norm(w: str) -> str:
    w = unicodedata.normalize("NFKC", w)
    w = _AR_DIACRITICS.sub("", w).translate(_AR_MAP)
    return _PUNCT.sub("", w).lower()


def parse_text(text: str) -> list[dict]:
    """Lines of the user's lyrics: {"kind": "lyric"|"section"|"blank", "words": [...], "text": ...}."""
    out = []
    for raw in text.replace("\r", "").split("\n"):
        s = raw.strip()
        if not s:
            out.append({"kind": "blank"})
        elif s.startswith("#"):
            continue  # ChordPro comment
        elif SECTION_RE.match(s) or (s.startswith("{") and s.endswith("}")):
            label = s.strip("[](){}: ")
            label = re.sub(r"^(c|comment)\s*:\s*", "", label, flags=re.I)
            out.append({"kind": "section", "text": label})
        else:
            # strip chords the user may have typed already ([C]) - we re-place them from the audio
            clean = re.sub(r"\[[^\]]*\]", "", s)
            out.append({"kind": "lyric", "words": clean.split()})
    return out


def _similar(a: str, b: str) -> bool:
    if not a or not b:
        return False
    return a == b or difflib.SequenceMatcher(None, a, b).ratio() >= 0.75


def align_words(user: list[str], heard: list[dict]) -> tuple[list[tuple[float, float] | None], float]:
    """Return per-user-word (start, end) or None, and the fraction of user words matched."""
    un = [norm(w) for w in user]
    hn = [norm(w["word"]) for w in heard]
    times: list[tuple[float, float] | None] = [None] * len(user)
    sm = difflib.SequenceMatcher(None, un, hn, autojunk=False)
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == "equal":
            for k in range(i2 - i1):
                times[i1 + k] = (heard[j1 + k]["start"], heard[j1 + k]["end"])
        elif tag == "replace":
            # fuzzy pairing inside replaced blocks (spelling variants, Whisper mishearing)
            j = j1
            for i in range(i1, i2):
                for jj in range(j, min(j2, j + 3)):
                    if _similar(un[i], hn[jj]):
                        times[i] = (heard[jj]["start"], heard[jj]["end"])
                        j = jj + 1
                        break
    matched = sum(1 for t in times if t) / max(1, len(user))
    return times, matched


def _interpolate(times: list[tuple[float, float] | None], lo: float, hi: float) -> list[tuple[float, float]]:
    n = len(times)
    out: list[tuple[float, float]] = [(0.0, 0.0)] * n
    known = [i for i, t in enumerate(times) if t]
    if not known:
        step = (hi - lo) / max(1, n)
        return [(lo + i * step, lo + (i + 1) * step) for i in range(n)]
    for i in range(n):
        if times[i]:
            out[i] = times[i]  # type: ignore[assignment]
            continue
        prev = max((k for k in known if k < i), default=None)
        nxt = min((k for k in known if k > i), default=None)
        a = times[prev][1] if prev is not None else max(lo, times[nxt][0] - 0.4 * (nxt - i))  # type: ignore[index]
        b = times[nxt][0] if nxt is not None else min(hi, times[prev][1] + 0.4 * (i - prev))  # type: ignore[index]
        pa = prev if prev is not None else i - 1
        pb = nxt if nxt is not None else i + 1
        frac = (i - pa) / max(1, pb - pa)
        t = a + (b - a) * frac
        out[i] = (t, t + 0.25)
    return out


def place_chords(text: str, chords: list[dict], lyrics: dict | None, duration: float,
                 flats: bool = False) -> dict:
    lines = parse_text(text)
    user_words = [w for ln in lines if ln["kind"] == "lyric" for w in ln["words"]]
    heard = [w for ln in (lyrics or {}).get("lines", []) for w in ln["words"]]
    sounding = [c for c in chords if not Chord.parse(c["label"]).is_none]
    lo = sounding[0]["start"] if sounding else 0.0
    hi = sounding[-1]["end"] if sounding else duration
    if heard:
        times, matched = align_words(user_words, heard)
        mode = "aligned" if matched >= 0.3 else "estimated"
    else:
        times, matched, mode = [None] * len(user_words), 0.0, "estimated"
    if mode == "estimated":
        times = [None] * len(user_words)
    timed = _interpolate(times, lo, hi)
    # chords -> words. A chord goes on the first word still sounding when it starts. Chords that start and end
    # inside a gap in the singing (intro, solo, outro) go on their own chord-only line instead.
    line_of: list[int] = []
    for li, ln in enumerate(lines):
        if ln["kind"] == "lyric":
            line_of += [li] * len(ln["words"])
    changes = []
    for c in sounding:
        if not changes or changes[-1]["label"] != c["label"]:
            changes.append(c)
    word_chords: list[list[str]] = [[] for _ in user_words]
    gap_before: dict[int, list[str]] = {}  # line index -> instrumental chords shown above that line
    outro: list[str] = []
    name = lambda lab: Chord.parse(lab).display(flats)  # noqa: E731
    wi = 0
    for ci, c in enumerate(changes):
        while wi < len(timed) and timed[wi][1] < c["start"] + 0.05:
            wi += 1
        if wi >= len(timed):
            outro.append(name(c["label"]))
            continue
        nxt = changes[ci + 1]["start"] if ci + 1 < len(changes) else float("inf")
        in_gap = c["start"] < timed[wi][0] - 1.0 and nxt < timed[wi][0] - 0.3
        if in_gap:
            gap_before.setdefault(line_of[wi], []).append(name(c["label"]))
        elif name(c["label"]) not in word_chords[wi][-1:]:
            word_chords[wi].append(name(c["label"]))
    # serialise to ChordPro keeping the user's lines
    out_lines = []
    k = 0
    for li, ln in enumerate(lines):
        if li in gap_before:
            out_lines.append(" ".join(f"[{c}]" for c in gap_before[li]))
        if ln["kind"] == "blank":
            out_lines.append("")
        elif ln["kind"] == "section":
            out_lines.append(f"{{c: {ln['text']}}}")
        else:
            toks = []
            for w in ln["words"]:
                toks.append("".join(f"[{c}]" for c in word_chords[k]) + w)
                k += 1
            out_lines.append(" ".join(toks))
    if outro:
        out_lines += ["", " ".join(f"[{c}]" for c in outro)]
    return {"body": "\n".join(out_lines), "mode": mode, "matched": round(matched, 3), "words": len(user_words)}


def word_times(text: str, lyrics: dict | None, chords: list[dict], duration: float) -> dict:
    """Timing for every lyric word of a sheet (in reading order), for karaoke play-along."""
    lines = parse_text(text)
    user_words = [w for ln in lines if ln["kind"] == "lyric" for w in ln["words"]]
    heard = [w for ln in (lyrics or {}).get("lines", []) for w in ln["words"]]
    sounding = [c for c in chords if not Chord.parse(c["label"]).is_none]
    lo = sounding[0]["start"] if sounding else 0.0
    hi = sounding[-1]["end"] if sounding else duration
    if heard:
        times, matched = align_words(user_words, heard)
        mode = "aligned" if matched >= 0.3 else "estimated"
    else:
        times, matched, mode = [None] * len(user_words), 0.0, "estimated"
    if mode == "estimated":
        times = [None] * len(user_words)
    timed = _interpolate(times, lo, hi)
    return {"times": [[round(a, 3), round(b, 3)] for a, b in timed], "mode": mode, "matched": round(matched, 3)}


def score_text(text: str, lyrics: dict | None) -> dict:
    """How well a lyrics text matches what is sung: share of its words found in the transcription, in order."""
    lines = parse_text(text)
    user_words = [w for ln in lines if ln["kind"] == "lyric" for w in ln["words"]]
    heard = [w for ln in (lyrics or {}).get("lines", []) for w in ln["words"]]
    if not user_words:
        return {"matched": 0.0, "coverage": 0.0, "words": 0}
    if not heard:
        return {"matched": 0.0, "coverage": 0.0, "words": len(user_words)}
    _, matched = align_words(user_words, heard)
    # coverage: share of the sung words the text accounts for (a short excerpt can't score 100%)
    _, cover = align_words([w["word"] for w in heard], [{"word": w, "start": 0, "end": 0} for w in user_words])
    return {"matched": round(matched, 3), "coverage": round(cover, 3), "words": len(user_words)}


def timed_lines(text: str, lyrics: dict | None, chords: list[dict], duration: float, source: str = "user") -> dict:
    """User / imported lyrics laid on the song's timeline, in the same shape as a transcription.

    Words found in the singing get their real times; the rest are spread between them and marked ``est``
    so the app can show them as unsure.
    """
    lines = parse_text(text)
    user_words = [w for ln in lines if ln["kind"] == "lyric" for w in ln["words"]]
    heard = [w for ln in (lyrics or {}).get("lines", []) for w in ln["words"]]
    sounding = [c for c in chords if not Chord.parse(c["label"]).is_none]
    lo = (heard[0]["start"] if heard else (sounding[0]["start"] if sounding else 0.0))
    hi = (heard[-1]["end"] if heard else (sounding[-1]["end"] if sounding else duration or 1.0))
    times, matched = align_words(user_words, heard) if heard else ([None] * len(user_words), 0.0)
    if matched < 0.15:
        times = [None] * len(user_words)
    timed = _interpolate(times, lo, hi)
    out, k, section = [], 0, None
    last = 0.0
    for ln in lines:
        if ln["kind"] == "section":
            section = ln["text"]
            continue
        if ln["kind"] != "lyric" or not ln["words"]:
            continue
        ws = []
        for w in ln["words"]:
            a, b = timed[k]
            a = max(a, last)
            b = max(b, a + 0.05)
            ws.append({"start": round(a, 3), "end": round(b, 3), "word": w, **({} if times[k] else {"est": True})})
            last = a
            k += 1
        line = {"start": ws[0]["start"], "end": ws[-1]["end"], "text": " ".join(ln["words"]), "words": ws}
        if section:
            line["section"] = section
            section = None
        out.append(line)
    lang = (lyrics or {}).get("language") or ("ar" if re.search(r"[؀-ۿ]", text) else "en")
    return {"language": lang, "source": source, "matched": round(matched, 3), "lines": out}
