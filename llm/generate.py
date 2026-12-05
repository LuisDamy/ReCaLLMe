"""Step 2 - GENERATE: turn notes text into flashcards and multiple-choice questions."""
import json
import math
import re
from concurrent.futures import ThreadPoolExecutor
from typing import Literal

from pydantic import BaseModel, ValidationError

from . import cache
from .config import CARDS_PER_CALL, NO_THINKING, PARALLEL_CALLS, TEXT_MODEL, client
from .read import clean

CHUNK_CHARS = 4000  # long notes are split so a small model keeps its focus


class Card(BaseModel):
    type: Literal["flashcard", "mcq"]
    question: str
    answer: str
    options: list[str] = []   # only for mcq: 4 choices, one equals the answer
    explanation: str = ""


# The model must answer with JSON in exactly this shape.
SCHEMA = {
    "type": "object",
    "properties": {
        "cards": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "type": {"type": "string", "enum": ["flashcard", "mcq"]},
                    "question": {"type": "string"},
                    "answer": {"type": "string"},
                    "options": {"type": "array", "items": {"type": "string"}},
                    "explanation": {"type": "string"},
                },
                "required": ["type", "question", "answer", "options", "explanation"],
            },
        }
    },
    "required": ["cards"],
}

SYSTEM = """You write study cards from a student's notes, in English.
Rules:
- Use ONLY facts that are in the notes. Never invent facts.
- One idea per card. Short, clear questions; short answers.
- "flashcard": a question and its answer. "options" is [].
- "mcq": a question, 4 "options", exactly one correct. "answer" is the correct option, copied exactly.
  Wrong options must be plausible.
- "explanation": one sentence saying why the answer is right.
Answer with JSON only: {"cards": [...]}"""


def generate_cards(text: str, count: int = 10) -> list[Card]:
    """Return about `count` cards, half flashcards and half MCQs (cached: same text = instant).

    Speed: long notes are not sent whole. At most count / CARDS_PER_CALL chunks are used,
    spread evenly over the text, and PARALLEL_CALLS of them are sent at the same time.
    """
    name = "cards-" + cache.key(text, count, TEXT_MODEL)
    cached = cache.get(name)
    if cached is not None:
        return [Card(**c) for c in cached]

    chunks = pick_chunks(split_text(text), max(1, math.ceil(count / CARDS_PER_CALL)))
    per_chunk = max(2, math.ceil(count / len(chunks)))
    with ThreadPoolExecutor(max_workers=max(1, PARALLEL_CALLS)) as pool:
        results = pool.map(lambda chunk: _generate_for_chunk(chunk, per_chunk), chunks)
    cards = dedupe([card for result in results for card in result])[:count]

    if cards:
        cache.put(name, [c.model_dump() for c in cards])
    return cards


def pick_chunks(chunks: list[str], n: int) -> list[str]:
    """Keep n chunks spread evenly from start to end (all of them if there are few)."""
    if len(chunks) <= n:
        return chunks
    step = len(chunks) / n
    return [chunks[int(i * step)] for i in range(n)]


def _generate_for_chunk(chunk: str, count: int) -> list[Card]:
    n_mcq = count // 2
    prompt = (f"Write {count} cards: {count - n_mcq} flashcards and {n_mcq} mcq.\n\n"
              f"NOTES:\n{chunk}")
    response = client.chat.completions.create(
        model=TEXT_MODEL,
        messages=[{"role": "system", "content": SYSTEM},
                  {"role": "user", "content": prompt}],
        temperature=0.4,
        max_tokens=4096,
        response_format={"type": "json_schema",
                         "json_schema": {"name": "cards", "schema": SCHEMA}},
        extra_body=NO_THINKING,
    )
    return parse_cards(response.choices[0].message.content)


def parse_cards(raw: str | None) -> list[Card]:
    """Parse the model's JSON and keep only valid cards."""
    text = clean(raw)
    match = re.search(r"\{.*\}", text, flags=re.DOTALL)  # tolerate text around the JSON
    try:
        items = json.loads(match.group(0) if match else text).get("cards", [])
    except (json.JSONDecodeError, AttributeError):
        return []
    cards = []
    for item in items:
        try:
            card = Card(**item)
        except (ValidationError, TypeError):
            continue
        if fix_card(card):
            cards.append(card)
    return cards


def fix_card(card: Card) -> bool:
    """Tidy a card in place. Return False if it is unusable."""
    card.question, card.answer = card.question.strip(), card.answer.strip()
    if not card.question or not card.answer:
        return False
    if card.type == "flashcard":
        card.options = []
        return True
    # mcq: unique options, and the answer must be one of them
    options = list(dict.fromkeys(o.strip() for o in card.options if o.strip()))
    matches = [o for o in options if o.lower() == card.answer.lower()]
    if not matches:
        return False
    card.answer = matches[0]
    card.options = options
    return 2 <= len(options) <= 6


def dedupe(cards: list[Card]) -> list[Card]:
    seen, unique = set(), []
    for card in cards:
        key = re.sub(r"\W+", " ", card.question.lower()).strip()
        if key not in seen:
            seen.add(key)
            unique.append(card)
    return unique


def split_text(text: str, size: int = CHUNK_CHARS) -> list[str]:
    """Split on blank lines into chunks of at most ~size characters."""
    chunks, current = [], ""
    for paragraph in re.split(r"\n\s*\n", text.strip()):
        if current and len(current) + len(paragraph) > size:
            chunks.append(current)
            current = ""
        current = f"{current}\n\n{paragraph}" if current else paragraph
    if current:
        chunks.append(current)
    return chunks or [""]
