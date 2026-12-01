from chordlab.analysis.lyrics_align import align_words, norm, parse_text, place_chords


def test_arabic_normalisation():
    assert norm("فيكَ") == norm("فيك")
    assert norm("أحبكَ") == norm("احبك")
    assert norm("الخطايا،") == norm("الخطايا")
    assert norm("حياتى") == norm("حياتي")


def test_sections_and_typed_chords_are_parsed():
    lines = parse_text("[العدد]\n[F]يسوع فادي حياتي\n\nChorus:\nأحبك")
    kinds = [l["kind"] for l in lines]
    assert kinds == ["section", "lyric", "blank", "section", "lyric"]
    assert lines[1]["words"] == ["يسوع", "فادي", "حياتي"]


def _heard(words, start=1.0, step=1.0):
    return [{"start": start + i * step, "end": start + i * step + 0.8, "word": w} for i, w in enumerate(words)]


def test_alignment_handles_mishearing_and_missing_words():
    user = "يسوع فادي حياتي يسوع يا من فيكَ نجاتي".split()
    heard = _heard(["يسوع", "فادى", "حياتي", "يسوع", "من", "فيك", "نجاتى"])  # "يا" missing, spelling variants
    times, matched = align_words(user, heard)
    assert matched >= 0.85
    assert times[0][0] == 1.0 and times[2][0] == 3.0 and times[6][0] == 6.0


def test_chords_land_on_user_words():
    text = "{c: العدد}\nيسوع فادي حياتي\nيسوع يا من فيك نجاتي"
    lyrics = {"lines": [{"words": _heard(["يسوع", "فادي", "حياتي"], 1.0, 1.0)},
                        {"words": _heard(["يسوع", "يا", "من", "فيك", "نجاتي"], 5.0, 0.8)}]}
    chords = [{"start": 0.0, "end": 2.0, "label": "F:maj"}, {"start": 2.0, "end": 5.0, "label": "C:maj"},
              {"start": 5.0, "end": 7.6, "label": "D:min"}, {"start": 7.6, "end": 9.0, "label": "G:min7"}]
    r = place_chords(text, chords, lyrics, 9.0, flats=True)
    assert r["mode"] == "aligned"
    lines = r["body"].split("\n")
    assert lines[0] == "{c: العدد}"
    assert lines[1] == "[F]يسوع [C]فادي حياتي"
    assert lines[2] == "[Dm]يسوع يا من [Gm7]فيك نجاتي"


def test_estimated_without_transcription():
    r = place_chords("line one here\nline two here", [{"start": 0, "end": 4, "label": "C:maj"}, {"start": 4, "end": 8, "label": "G:maj"}], None, 8.0)
    assert r["mode"] == "estimated" and "[C]" in r["body"] and "[G]" in r["body"]


def test_intro_and_outro_chords_get_their_own_lines():
    lyrics = {"lines": [{"words": _heard(["one", "two", "three"], 10.0, 1.0)}]}
    chords = [{"start": 0, "end": 3, "label": "A:min"}, {"start": 3, "end": 6, "label": "F:maj"},
              {"start": 6, "end": 9.5, "label": "C:maj"}, {"start": 9.5, "end": 12, "label": "G:maj"},
              {"start": 12, "end": 13, "label": "E:min"}, {"start": 15, "end": 18, "label": "A:min"}, {"start": 18, "end": 20, "label": "F:maj"}]
    r = place_chords("one two three", chords, lyrics, 20.0)
    assert r["body"].split("\n") == ["[Am] [F] [C]", "[G]one two [Em]three", "", "[Am] [F]"]


def test_word_times_for_karaoke():
    from chordlab.analysis.lyrics_align import word_times
    lyrics = {"lines": [{"words": _heard(["يسوع", "فادي", "حياتي"], 2.0, 1.0)}]}
    r = word_times("{title: x}\n# note\n[F]يسوع [C]فادي حياتي", lyrics, [{"start": 0, "end": 6, "label": "F:maj"}], 6.0)
    assert r["mode"] == "aligned" and [t[0] for t in r["times"]] == [2.0, 3.0, 4.0]
