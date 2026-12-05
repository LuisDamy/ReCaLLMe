"""The HTTP API around the two LLM steps, plus the study web app.

    GET  /              the web app (web/index.html)
    GET  /health        is the model server reachable, and are the models there?
    POST /read          file upload  -> {"text": ...}
    POST /generate      {"text", "count"} -> {"cards": [...]}
    GET  /api/samples   the files in samples/, to try the app without uploading
    GET  /samples/...   one sample file
"""
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import config
from .generate import Card, generate_cards
from .read import read_file

app = FastAPI(title="ReCaLLMe LLM service")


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
