"""The HTTP API around the two LLM steps, plus the study web app.

    GET  /              the web app (web/index.html)
    GET  /health        is the model server reachable, and are the models there?
    POST /read          file upload  -> {"text": ...}
    POST /generate      {"text", "count"} -> {"cards": [...]}
    POST /mindmap       {"text", "max_branches"} -> mind map (topic, nodes, edges)
    POST /grade-recall  {"concept", "reference_summary", "student_answer"} -> mastery + feedback
    POST /socratic      {"concept_a", "concept_b", "context"} -> a question linking two concepts
    GET  /api/samples   the files in samples/, to try the app without uploading
    GET  /samples/...   one sample file

CORS is open so the mobile app (Expo, on another port or a phone) can call the service.
"""
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import config
from .generate import Card, generate_cards
from .mindmap import MindMap, RecallGrade, SocraticResponse, generate_mindmap, grade_recall, socratic_connection
from .read import read_file

app = FastAPI(title="ReCaLLMe LLM service")
# The service runs on the student's own machine; the mobile app calls it from another
# origin (Expo web on :8081, or a phone on the Wi-Fi), so allow any origin.
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


class GenerateRequest(BaseModel):
    text: str
    count: int = Field(10, ge=1, le=50)


@app.get("/health")
def health():
    try:
        available = {m.id for m in config.client.models.list()}
    except Exception as error:
        raise HTTPException(503, f"Cannot reach the model server at {config.LLM_BASE_URL}: {error}")
    wanted = {"vision": config.VISION_MODEL, "text": config.TEXT_MODEL}
    missing = [m for m in wanted.values() if m not in available]
    return {"server": config.LLM_BASE_URL, "models": wanted,
            "missing": missing, "ok": not missing}


@app.post("/read")
def read(file: UploadFile = File(...)):
    # A plain "def" (not "async def"): FastAPI runs it in a worker thread, so a slow
    # vision-model call does not block the other requests.
    try:
        text = read_file(file.filename or "", file.file.read())
    except ValueError as error:
        raise HTTPException(400, str(error))
    return {"text": text}


@app.post("/generate", response_model=dict[str, list[Card]])
def generate(request: GenerateRequest):
    if not request.text.strip():
        raise HTTPException(400, "The text is empty.")
    return {"cards": generate_cards(request.text, request.count)}



# ---------------------------------------------------------------- mind map (mobile app)
class MindMapRequest(BaseModel):
    text: str
    max_branches: int = Field(5, ge=2, le=8)


class RecallRequest(BaseModel):
    concept: str
    reference_summary: str
    student_answer: str = ""


class SocraticRequest(BaseModel):
    concept_a: str
    concept_b: str
    context: str = ""


@app.post("/mindmap", response_model=MindMap)
def mindmap(request: MindMapRequest):
    if not request.text.strip():
        raise HTTPException(400, "The text is empty.")
    return generate_mindmap(request.text, request.max_branches)


@app.post("/grade-recall", response_model=RecallGrade)
def recall(request: RecallRequest):
    return grade_recall(request.concept, request.reference_summary, request.student_answer)


@app.post("/socratic", response_model=SocraticResponse)
def socratic(request: SocraticRequest):
    return socratic_connection(request.concept_a, request.concept_b, request.context)

# ---------------------------------------------------------------- web app and samples
ROOT = Path(__file__).resolve().parent.parent
SAMPLES = ROOT / "samples"
SAMPLE_TYPES = {".jpg", ".jpeg", ".png", ".webp", ".heic", ".pdf", ".txt", ".md"}


@app.get("/api/samples")
def samples():
    files = sorted(p for p in SAMPLES.rglob("*") if p.is_file() and p.suffix.lower() in SAMPLE_TYPES)
    return {"samples": [{"path": str(p.relative_to(SAMPLES)), "folder": p.parent.name,
                         "kb": round(p.stat().st_size / 1024)} for p in files]}


if SAMPLES.is_dir():
    app.mount("/samples", StaticFiles(directory=SAMPLES), name="samples")
app.mount("/", StaticFiles(directory=ROOT / "web", html=True), name="web")  # last: catches the rest
