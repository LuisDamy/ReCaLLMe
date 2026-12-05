from pathlib import Path

import pytest
from conftest import FAKE_TRANSCRIPTION, fake
from fastapi.testclient import TestClient

from llm import generate_cards, read_file
from llm.api import app
from llm import cache, config
from llm.generate import parse_cards, pick_chunks, split_text

SAMPLES = Path(__file__).resolve().parent.parent / "samples" / "demo"
api = TestClient(app)


def sent_an_image():
    content = fake.requests[-1]["messages"][-1]["content"]
    return isinstance(content, list) and content[0]["type"] == "image_url"


def test_read_text_file_needs_no_model():
    before = len(fake.requests)
    text = read_file("photosynthesis.md", (SAMPLES / "photosynthesis.md").read_bytes())
    assert "RuBisCO" in text and len(fake.requests) == before


def test_read_image_uses_vision_model_and_cleans_output():
    text = read_file("photosynthesis.png", (SAMPLES / "photosynthesis.png").read_bytes())
    assert text == FAKE_TRANSCRIPTION  # <think> block removed
    assert sent_an_image() and fake.requests[-1]["model"] == "qwen3-vl:4b-instruct"


def test_read_pdf_with_text_layer_needs_no_model():
    before = len(fake.requests)
    text = read_file("photosynthesis.pdf", (SAMPLES / "photosynthesis.pdf").read_bytes())
    assert "Calvin cycle" in text and len(fake.requests) == before


def test_read_scanned_pdf_uses_vision_model():
    text = read_file("photosynthesis-scan.pdf", (SAMPLES / "photosynthesis-scan.pdf").read_bytes())
    assert text == FAKE_TRANSCRIPTION and sent_an_image()


def test_unsupported_file_type():
    with pytest.raises(ValueError):
        read_file("song.mp3", b"...")


def test_generate_keeps_only_valid_unique_cards():
    cards = generate_cards("Some notes about photosynthesis.", count=10)
    assert [c.question for c in cards] == ["Where does photosynthesis happen?",
                                           "Which enzyme fixes CO2?"]
    request = fake.requests[-1]
    assert request["model"] == "qwen3:4b"
    assert request["response_format"]["type"] == "json_schema"


def test_parse_cards_survives_garbage():
    assert parse_cards("sorry, I can't") == []
    assert parse_cards(None) == []


def test_mcq_answer_is_matched_case_insensitively():
    raw = '{"cards":[{"type":"mcq","question":"Q?","answer":"rubisco","options":["RuBisCO","X","Y","Z"],"explanation":""}]}'
    assert parse_cards(raw)[0].answer == "RuBisCO"


def test_split_text_keeps_everything():
    text = "\n\n".join(f"Paragraph {i} " + "x" * 900 for i in range(10))
    chunks = split_text(text, size=4000)
    assert len(chunks) == 3
    assert all(f"Paragraph {i} " in "".join(chunks) for i in range(10))


def test_api_health_read_generate():
    health = api.get("/health").json()
    assert health["ok"] and health["missing"] == []

    with open(SAMPLES / "photosynthesis.png", "rb") as f:
        text = api.post("/read", files={"file": ("photosynthesis.png", f, "image/png")}).json()["text"]
    assert text == FAKE_TRANSCRIPTION

    cards = api.post("/generate", json={"text": text, "count": 5}).json()["cards"]
    assert len(cards) == 2 and cards[1]["options"][0] == "RuBisCO"

    assert api.post("/generate", json={"text": "  "}).status_code == 400
    assert api.post("/read", files={"file": ("a.mp3", b"x")}).status_code == 400


def test_pick_chunks_spreads_over_the_text():
    chunks = [f"c{i}" for i in range(10)]
    assert pick_chunks(chunks, 2) == ["c0", "c5"]
    assert pick_chunks(chunks[:3], 5) == ["c0", "c1", "c2"]


def test_long_text_uses_few_model_calls():
    text = "\n\n".join(f"Paragraph {i} " + "x" * 900 for i in range(40))  # ~10 chunks
    before = len(fake.requests)
    generate_cards(text, count=10)
    assert len(fake.requests) - before == 2  # 10 cards / 5 per call, not one call per chunk


def test_cache_makes_the_second_run_free(tmp_path, monkeypatch):
    monkeypatch.setattr(cache, "CACHE_DIR", str(tmp_path))
    image = (SAMPLES / "photosynthesis.png").read_bytes()
    before = len(fake.requests)
    first = read_file("a.png", image)
    second = read_file("b.png", image)
    cards1 = generate_cards(first, count=4)
    cards2 = generate_cards(first, count=4)
    assert first == second and cards1 == cards2
    assert len(fake.requests) - before == 2  # one read + one generate, then cache hits


def test_api_mindmap_recall_and_socratic():
    mm = api.post("/mindmap", json={"text": "Photosynthesis notes", "max_branches": 4}).json()
    assert mm["topic"] == "Photosynthesis"
    assert len(mm["nodes"]) == 5  # root + 2 branches + 2 subconcepts
    assert len(mm["edges"]) == 4

    empty_grade = api.post("/grade-recall", json={
        "concept": "Light Reactions",
        "reference_summary": "Chlorophyll absorbs light.",
        "student_answer": "   ",
    }).json()
    assert empty_grade["mastery"] == "red"

    grade = api.post("/grade-recall", json={
        "concept": "Light Reactions",
        "reference_summary": "Chlorophyll absorbs light to make ATP.",
        "student_answer": "Chlorophyll captures light energy to produce ATP.",
    }).json()
    assert grade["mastery"] == "green" and grade["missing_point"] == ""

    soc = api.post("/socratic", json={
        "concept_a": "Light Reactions",
        "concept_b": "Calvin Cycle",
        "context": "Photosynthesis",
    }).json()
    assert "Calvin Cycle" in soc["question"]
    assert api.post("/mindmap", json={"text": "   "}).status_code == 400
