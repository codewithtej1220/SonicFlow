"""Wispr Flow first, Shruti as backup, nothing translated, and Hindi slips that count."""
import wave

import numpy as np
import pytest

from app.intelligence.scoring import compute_scores, language_penalty, score_summary_text
from app.intelligence.speech import transcriber
from app.intelligence.speech.analyser import analyse_speech, generate_speech_feedback
from app.intelligence.speech.audio import MAX_REGION_SECONDS, SR, decode_audio, speech_regions
from app.intelligence.speech.bridges import find_bridges, hindi_word_positions
from app.intelligence.types import NLPAnalysis, TranscriptSegment


def _tone(seconds: float) -> np.ndarray:
    t = np.arange(int(seconds * SR)) / SR
    return (0.3 * np.sin(2 * np.pi * 180 * t)).astype(np.float32)


def _silence(seconds: float) -> np.ndarray:
    return np.zeros(int(seconds * SR), np.float32)


def _wav(path, audio):
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((audio * 32767).astype(np.int16).tobytes())
    return path


class FakeShruti:
    def __init__(self, *texts):
        self.texts = list(texts)

    def transcribe(self, clip, language=None):
        assert language is None   # forcing one language is how slips got lost
        return {"text": self.texts.pop(0)}


# --- speech regions ---

def test_regions_split_at_pauses_and_ignore_clicks():
    audio = np.concatenate([_silence(0.5), _tone(2), _silence(0.3), _tone(1), _silence(1),
                            _tone(2), _silence(1), _tone(0.05), _silence(0.5)])
    regions = speech_regions(audio)
    assert [(round(a, 1), round(b, 1)) for a, b in regions] == [(0.5, 3.8), (4.8, 6.8)]


def test_long_speech_is_cut_into_readable_regions_without_losing_any():
    regions = speech_regions(_tone(70))
    assert len(regions) >= 3 and all(b - a <= MAX_REGION_SECONDS + 0.1 for a, b in regions)
    assert regions[0][0] == 0.0 and regions[-1][1] == pytest.approx(70, abs=0.1)
    assert all(b == pytest.approx(c, abs=0.05) for (_, b), (c, _) in zip(regions, regions[1:]))


def test_no_speech_gives_no_regions():
    assert speech_regions(_silence(3)) == [] and speech_regions(np.zeros(0, np.float32)) == []


def test_decode_audio(tmp_path):
    audio = decode_audio(_wav(tmp_path / "a.wav", _tone(1)))
    assert audio.dtype == np.float32 and audio.size == pytest.approx(SR, abs=200) and 0.25 < audio.max() < 0.35


def test_unreadable_recording_gives_a_clear_message(tmp_path):
    for name, content in (("broken.webm", b"not audio" * 300), ("empty.webm", b"")):
        path = tmp_path / name
        path.write_bytes(content)
        with pytest.raises(ValueError, match="record it again") as err:
            decode_audio(path)
        assert str(tmp_path) not in str(err.value)


@pytest.mark.parametrize("heard, kept", [
    ("आई " * 51, "आई "),
    ("so " + "the panel is " * 6 + "cheap", "so the panel is cheap"),
    ("मौसम " + "आधारित " * 25 + "today", "मौसम आधारित today"),
    ("no no no no", "no no no no"),                              # people do say this
    ("I I I think the the cat is very very very good", "I I I think the the cat is very very very good"),
    ("one two three four five six", "one two three four five six"),
    ("an ant and an antelope", "an ant and an antelope"),
    ("", ""),
])
def test_only_stuck_repeats_are_collapsed(heard, kept):
    assert transcriber.collapse_loops(heard).split() == kept.split()


def test_a_hum_is_not_scored_as_a_talk(tmp_path, monkeypatch):
    monkeypatch.setattr(transcriber, "_run_shruti", lambda clips: [("आई " * 51).strip() for _ in clips])
    segments, _ = transcriber.transcribe_audio_file(_wav(tmp_path / "hum.wav", _tone(8)))
    assert analyse_speech(segments).total_words == 1   # below the 5 words needed for analysis


# --- which transcript is used ---

REGIONS = [(0.0, 20.0), (21.0, 31.0)]   # 30 seconds of speech


@pytest.mark.parametrize("words, usable", [(0, False), (4, False), (20, False), (60, True), (150, True), (400, False)])
def test_wispr_text_must_fit_the_recording(words, usable):
    assert transcriber.is_wispr_usable("word " * words, REGIONS) is usable
    assert transcriber.is_wispr_usable("word " * words, []) is False


def test_wispr_text_is_kept_word_for_word_and_timed_by_the_audio():
    text = "Um, aaj main solar energy ke baare mein baat karunga. It is, like, useful. " * 4
    segments = transcriber.spread_text(text, REGIONS)
    assert " ".join(s.text for s in segments) == " ".join(text.split())
    assert [(s.start, s.end) for s in segments] == REGIONS
    assert len(segments[0].text.split()) == pytest.approx(2 * len(segments[1].text.split()), abs=2)


def test_wispr_first_then_shruti(tmp_path, monkeypatch):
    path = _wav(tmp_path / "talk.wav", np.concatenate([_tone(3), _silence(1), _tone(3)]))
    monkeypatch.setattr(transcriber, "_run_shruti", lambda clips: pytest.fail("Shruti isn't needed"))
    segments, source = transcriber.transcribe_audio_file(path, "um yeh panels bahut useful hain and they are cheap")
    assert source == "wispr"
    assert " ".join(s.text for s in segments) == "um yeh panels bahut useful hain and they are cheap"

    for incomplete in ("", "um hello"):
        fake = FakeShruti("um so i think यह बहुत अच्छा है", "it is cheap")
        monkeypatch.setattr(transcriber, "_load_shruti", lambda: fake)
        monkeypatch.setattr(transcriber, "_run_shruti", transcriber._transcribe_clips)   # without the extra process
        segments, source = transcriber.transcribe_audio_file(path, incomplete)
        assert source == "shruti"
        # The Hindi is still Hindi, and it reaches the slip check.
        assert [s.text for s in segments] == ["Um so I think यह बहुत अच्छा है।", "It is cheap."]
        assert len(find_bridges(" ".join(s.text for s in segments))) == 1


def test_shruti_restarts_once_if_its_process_stops(monkeypatch):
    from concurrent.futures import Future

    def pools(*results):
        made = iter(results)

        class FakePool:
            def __init__(self, **_):
                self.result = next(made)

            def submit(self, fn, clips):
                future = Future()
                if self.result is None:
                    future.set_exception(transcriber.BrokenProcessPool())
                else:
                    future.set_result(self.result)
                return future

        monkeypatch.setattr(transcriber, "_pool", None)
        monkeypatch.setattr(transcriber, "ProcessPoolExecutor", FakePool)

    pools(None, ["hello"])
    assert transcriber._run_shruti([]) == ["hello"]
    pools(None, None)
    with pytest.raises(RuntimeError, match="memory"):
        transcriber._run_shruti([])


def test_short_pauses_are_commas_and_long_ones_end_sentences():
    segments = [TranscriptSegment("um", 0, 1), TranscriptSegment("i'm ready", 1.65, 3), TranscriptSegment("let's go", 4, 5)]
    assert [s.text for s in transcriber.add_punctuation(segments)] == ["Um,", "I'm ready.", "Let's go."]
    assert transcriber.add_punctuation([]) == []


def test_missing_recording():
    with pytest.raises(FileNotFoundError):
        transcriber.transcribe_audio_file(transcriber.Path("missing.wav"))


# --- slips ---

@pytest.mark.parametrize("text, slips", [
    ("This panel is bahut expensive.", 1),                     # one clear word
    ("This panel is बहुत expensive.", 1),                      # one word in Hindi script
    ("Yeh mera project hai. It is cheap. यह सस्ता है।", 2),
    ("Solar ki jai.", 0),                                       # one word that could be a name
    ("I used MATLAB for the simulation.", 0),
    ("Mere words. The jab hurt. Abhi came along. Ke Huy Quan won.", 0),
    ("I have a main idea to hum, and so on.", 0),
])
def test_slips_are_found_without_flagging_english(text, slips):
    assert len(find_bridges(text)) == slips
    assert bool(hindi_word_positions(text)) is bool(slips)


def test_slip_positions_count_and_time():
    text = "It is cheap. Yeh bahut accha hai."
    assert hindi_word_positions(text) == {3, 4, 5, 6}
    bridge, = find_bridges(text, {3: 7.5})
    assert (bridge.hindi_words, bridge.timestamp, bridge.kind) == (4, 7.5, "mixed")


def _speech(text):
    speech = analyse_speech([TranscriptSegment(text, 0.0, 30.0)])
    speech.bridges = find_bridges(speech.full_text)
    return speech


def test_slips_lower_clarity_and_reach_the_feedback():
    english = _speech("The panels are cheap and they last for twenty years. " * 5)
    mixed = _speech("The panels are cheap and they last for twenty years. " * 4 + "यह बहुत अच्छा है।")
    nlp = NLPAnalysis(clarity_score=80)
    before, after = compute_scores(english, nlp), compute_scores(mixed, nlp)
    assert language_penalty(english) == 0 and before.clarity_score == 80
    assert after.clarity_score == pytest.approx(80 - (2 + 40 * mixed.hindi_share), abs=0.06)
    assert mixed.slips_per_minute == 2.0 and after.overall_score < before.overall_score

    messages = [e["message"] for e in generate_speech_feedback(mixed)]
    assert any(m.startswith("You switched to Hindi once") for m in messages)
    assert any("यह बहुत अच्छा है।" in m for m in messages)
    assert "Switched to Hindi" in score_summary_text(after, nlp, mixed)["weaknesses"]
    assert not any("Hindi" in e["message"] for e in generate_speech_feedback(english))


def test_slip_penalty_has_a_limit():
    assert language_penalty(_speech("यह बहुत अच्छा है। " * 40)) == 30
    assert compute_scores(_speech("यह बहुत अच्छा है। " * 40), NLPAnalysis(clarity_score=10)).clarity_score == 0
