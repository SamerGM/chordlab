import pytest

from chordlab.theory.capo import suggest_capo
from chordlab.theory.chords import Chord
from chordlab.theory.harmony import common_progressions, analyze_progression, roman
from chordlab.theory.key import detect_key
from chordlab.theory.shapes import shapes_for, tuning_notes
from chordlab.theory.simplify import simplify_label, simplify_segments
from chordlab.theory.tab import assign_frets, ascii_tab


@pytest.mark.parametrize("inp,label,disp", [
    ("C:maj7/E", "C:maj7/E", "Cmaj7/E"), ("Am7/G", "A:min7/G", "Am7/G"), ("F#m7b5", "F#:hdim7", "F#m7b5"),
    ("Bb6/9", "Bb:69", "Bb6/9"), ("G13", "G:13", "G13"), ("Dsus4", "D:sus4", "Dsus4"), ("E:min/b3", "E:min/G", "Em/G"),
    ("N", "N", "N.C."), ("C/C", "C:maj", "C"),
])
def test_parse_roundtrip(inp, label, disp):
    c = Chord.parse(inp)
    assert c.label() == label
    assert c.display() == disp
    assert Chord.parse(c.label()) == c


def test_flats_and_transpose():
    assert Chord.parse("Bb").display() == "Bb"
    c = Chord.parse("A:min/G").transpose(2)
    assert c.label() == "B:min/A"
    assert Chord.parse("C").transpose(-1).display(flats=True) == "B"
    assert Chord.parse("C").transpose(1).display(flats=True) == "Db"


def test_bad_chord():
    with pytest.raises(ValueError):
        Chord.parse("Hmaj7")
    with pytest.raises(ValueError):
        Chord.parse("Cxyz")


def test_mir_eval_labels_are_valid():
    import mir_eval
    from chordlab.theory.chords import QUALITIES
    for q in QUALITIES:
        for bass in (None, 4):
            lab = Chord(0, q, bass).mir_eval_label()
            mir_eval.chord.encode(lab)  # raises on invalid syntax


def test_simplify_levels():
    assert simplify_label("C:maj9/E", "intermediate") == "C:maj7/E"
    assert simplify_label("C:maj9/E", "beginner") == "C:maj"
    assert simplify_label("B:hdim7", "beginner") == "B:min"
    assert simplify_label("G:13", "beginner") == "G:7"
    segs = [{"start": 0, "end": 1, "label": "C:maj7"}, {"start": 1, "end": 2, "label": "C:maj9"}, {"start": 2, "end": 3, "label": "G:maj"}]
    out = simplify_segments(segs, "beginner")
    assert [s["label"] for s in out] == ["C:maj", "G:maj"] and out[0]["end"] == 2


def test_key_detection():
    prog = ["C:maj", "A:min", "F:maj", "G:7"] * 4
    segs = [{"start": i, "end": i + 1, "label": l} for i, l in enumerate(prog)]
    k = detect_key(segs)
    assert k["name"] == "C major"
    prog = ["A:min", "D:min", "E:7", "A:min"] * 4
    segs = [{"start": i, "end": i + 1, "label": l} for i, l in enumerate(prog)]
    assert detect_key(segs)["name"] == "A minor"


def test_roman_numerals():
    assert roman(Chord.parse("G:7"), 0, "major")["numeral"] == "V7"
    assert roman(Chord.parse("D:7"), 0, "major")["note"] == "secondary dominant"
    assert roman(Chord.parse("F:min"), 0, "major")["note"].startswith("borrowed")
    assert roman(Chord.parse("B:hdim7"), 0, "major")["numeral"] == "viiø7"
    assert roman(Chord.parse("E:7"), 9, "minor")["diatonic"] is True  # harmonic-minor V
    segs = [{"start": i, "end": i + 1, "label": l} for i, l in enumerate(["C:maj", "G:maj", "A:min", "F:maj"] * 3)]
    ana = analyze_progression(segs, {"root": 0, "mode": "major", "name": "C major"})
    assert common_progressions(ana)[0]["progression"] == "I – V – vi – IV"


def test_guitar_shapes_are_standard_open_chords():
    assert shapes_for("C:maj")[0]["frets"] == [None, 3, 2, 0, 1, 0]
    assert shapes_for("G:maj")[0]["frets"] == [3, 2, 0, 0, 0, 3]
    assert shapes_for("A:min")[0]["frets"] == [None, 0, 2, 2, 1, 0]
    assert shapes_for("E:maj")[0]["frets"] == [0, 2, 2, 1, 0, 0]
    # every shape must contain the chord's notes and have the bass lowest
    for s in shapes_for("C:maj7/E", limit=10):
        notes = [n for n in s["notes"] if n is not None]
        assert min(notes) % 12 == 4
        assert {0, 4, 11} <= {n % 12 for n in notes}


def test_other_instruments_and_tunings():
    assert shapes_for("C:maj", "ukulele")[0]["frets"] == [0, 0, 0, 3]
    assert shapes_for("D:maj", "guitar", "drop_d")
    assert shapes_for("G:maj", "banjo", "open_g")[0]["frets"] == [0, 0, 0, 0, 0]
    assert shapes_for("C:maj", "mandolin")
    assert shapes_for("E:maj", "bass")
    piano = shapes_for("C:maj7", "piano")[0]
    assert piano["right_hand"] == [60, 64, 67, 71]
    assert tuning_notes("guitar", "E2 A2 D3 G3 B3 E4") == tuning_notes("guitar", "standard")


def test_capo_suggestion_prefers_open_shapes():
    # Bb-Eb-F-Gm played at capo 3 becomes G-C-D-Em
    segs = [{"start": i, "end": i + 1, "label": l} for i, l in enumerate(["A#:maj", "D#:maj", "F:maj", "G:min"] * 4)]
    best = suggest_capo(segs)[0]
    assert best["capo"] in (1, 3, 6, 8)
    assert best["capo"] == 3 or best["score"] < suggest_capo(segs)[1]["score"] + 1


def test_tab_assignment_playable():
    notes = [{"start": i * 0.25, "end": i * 0.25 + 0.2, "pitch": p, "velocity": 0.8}
             for i, p in enumerate([64, 67, 69, 71, 72, 71, 69, 67])]
    tabbed = assign_frets(notes)
    fretted = [n["fret"] for n in tabbed if n["fret"] > 0]
    assert len(tabbed) == len(notes)
    assert max(fretted) - min(fretted) <= 4  # a scale run is played in one hand position
    txt = ascii_tab(tabbed, [i * 0.5 for i in range(10)])
    assert txt.count("\n") >= 5
