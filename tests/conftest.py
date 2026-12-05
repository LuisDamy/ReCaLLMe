"""Start a fake OpenAI-compatible model server, so tests run without a real model."""
import json
import os
import socket
import sys
import threading
import time
from pathlib import Path

import uvicorn
from fastapi import FastAPI, Request

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

FAKE_TRANSCRIPTION = "# Photosynthesis\n\nChlorophyll absorbs red and blue light."
FAKE_CARDS = {"cards": [
    {"type": "flashcard", "question": "Where does photosynthesis happen?",
     "answer": "In the chloroplasts", "options": [], "explanation": "Stated in the notes."},
    {"type": "mcq", "question": "Which enzyme fixes CO2?", "answer": "RuBisCO",
     "options": ["RuBisCO", "Amylase", "ATP synthase", "Lipase"], "explanation": "Calvin cycle."},
    # invalid: the answer is not one of the options -> must be dropped
    {"type": "mcq", "question": "Broken card?", "answer": "Z",
     "options": ["A", "B", "C", "D"], "explanation": ""},
    # duplicate of the first question -> must be dropped
    {"type": "flashcard", "question": "Where does photosynthesis happen??",
     "answer": "Chloroplasts", "options": [], "explanation": ""},
]}
FAKE_MINDMAP = {
    "central_topic": "Photosynthesis",
    "branches": [
        {
            "concept": "Light Reactions",
            "summary": "Chlorophyll in thylakoids absorbs red and blue light to produce ATP and NADPH.",
            "relation": "captures light in",
            "subconcepts": [
                {
                    "concept": "Chlorophyll",
                    "summary": "Pigment absorbing red and blue wavelengths.",
                    "relation": "uses pigment",
                }
            ],
        },
        {
            "concept": "Calvin Cycle",
            "summary": "RuBisCO fixes carbon dioxide into glucose inside the stroma.",
            "relation": "synthesizes sugar via",
            "subconcepts": [
                {
                    "concept": "RuBisCO",
                    "summary": "Key carbon-fixing enzyme in the stroma.",
                    "relation": "catalyzed by",
                }
            ],
        },
    ],
}
FAKE_RECALL = {
    "mastery": "green",
    "feedback": "Spot on! You accurately explained light absorption and ATP generation.",
    "missing_point": "",
}
FAKE_SOCRATIC = {
    "question": "How do the ATP and NADPH from Light Reactions power the Calvin Cycle?",
    "hint": "Think about the energy carriers moving from thylakoids to the stroma.",
}

fake = FastAPI()
fake.requests = []


@fake.get("/v1/models")
def models():
    return {"object": "list", "data": [{"id": m, "object": "model", "owned_by": "test"}
                                       for m in ("qwen3-vl:4b-instruct", "qwen3:4b")]}


@fake.post("/v1/chat/completions")
async def chat(request: Request):
    body = await request.json()
    fake.requests.append(body)
    content = body["messages"][-1]["content"]
    has_image = isinstance(content, list) and any(p.get("type") == "image_url" for p in content)
    schema_name = (
        body.get("response_format", {}).get("json_schema", {}).get("name")
        if isinstance(body.get("response_format"), dict)
        else None
    )
    payload_by_schema = {
        "mindmap": FAKE_MINDMAP,
        "recall_grade": FAKE_RECALL,
        "socratic": FAKE_SOCRATIC,
    }
    payload = payload_by_schema.get(schema_name, FAKE_CARDS)
    # Wrap answers the way real models sometimes do, to test the cleaning.
    answer = (f"<think>hmm</think>{FAKE_TRANSCRIPTION}" if has_image
              else "```json\n" + json.dumps(payload) + "\n```")
    return {"id": "x", "object": "chat.completion", "created": 0, "model": body["model"],
            "choices": [{"index": 0, "finish_reason": "stop",
                         "message": {"role": "assistant", "content": answer}}],
            "usage": {"prompt_tokens": 1, "completion_tokens": 1, "total_tokens": 2}}


def _free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


PORT = _free_port()
os.environ["LLM_BASE_URL"] = f"http://127.0.0.1:{PORT}/v1"
os.environ["CACHE_DIR"] = ""  # tests count model calls: no cache unless a test turns it on
_server = uvicorn.Server(uvicorn.Config(fake, host="127.0.0.1", port=PORT, log_level="warning"))
threading.Thread(target=_server.run, daemon=True).start()
while not _server.started:
    time.sleep(0.05)
