"""Step 1 - READ: turn an image, PDF or text file into plain text (Markdown)."""
import base64
import io
import re
from pathlib import Path

import pymupdf
from PIL import Image, ImageOps
from pillow_heif import register_heif_opener

from . import cache
from .config import IMAGE_MAX_SIDE, MAX_PDF_PAGES, MAX_SCANNED_PAGES, NO_THINKING, VISION_MODEL, client

register_heif_opener()  # lets Pillow open iPhone .heic photos

IMAGE_TYPES = {".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif", ".bmp", ".gif"}
TEXT_TYPES = {".txt", ".md"}

READ_PROMPT = """This is a photo or scan of study material (handwritten notes, a textbook page, a whiteboard or slides).
Transcribe ALL of its content as faithfully as you can.
- Keep the structure: use Markdown headings, lists and tables.
- Write formulas in LaTeX, e.g. $E = mc^2$.
- For a drawing or diagram, write one line: [Diagram: short description].
- If a word is unreadable, write [?].
Output only the transcription, nothing else."""


def read_file(filename: str, data: bytes) -> str:
    """Return the text content of an uploaded file (cached: same file = instant)."""
    ext = Path(filename).suffix.lower()
    if ext in TEXT_TYPES:
        return data.decode("utf-8", errors="replace").strip()
    if ext not in IMAGE_TYPES and ext != ".pdf":
        raise ValueError(f"Unsupported file type '{ext}'. Use an image, a PDF, .txt or .md.")
    name = "read-" + cache.key(data, VISION_MODEL, IMAGE_MAX_SIDE, MAX_PDF_PAGES)
    text = cache.get(name)
    if text is None:
        text = read_image(data) if ext in IMAGE_TYPES else read_pdf(data)
        cache.put(name, text)
    return text


def read_image(data: bytes) -> str:
    """Send one image to the vision model and return its transcription."""
    response = client.chat.completions.create(
        model=VISION_MODEL,
        messages=[{"role": "user", "content": [
            {"type": "image_url", "image_url": {"url": _to_data_url(data)}},
            {"type": "text", "text": READ_PROMPT},
        ]}],
        temperature=0.1,
        max_tokens=2048,
        extra_body=NO_THINKING,
    )
    return clean(response.choices[0].message.content)


def read_pdf(data: bytes) -> str:
    """Use the PDF's own text when it has one; send scanned pages to the vision model."""
    pages, scanned = [], 0
    with pymupdf.open(stream=data, filetype="pdf") as pdf:
        for number, page in enumerate(pdf, start=1):
            if number > MAX_PDF_PAGES:
                break
            text = page.get_text().strip()
            if len(text) < 50 and scanned < MAX_SCANNED_PAGES:  # a scan or a photo
                scanned += 1
                text = read_image(page.get_pixmap(dpi=120).tobytes("png"))
            pages.append(text)
    return "\n\n".join(p for p in pages if p)


def _to_data_url(data: bytes) -> str:
    """Fix rotation, shrink big photos and encode them as a JPEG data URL."""
    image = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")
    image.thumbnail((IMAGE_MAX_SIDE, IMAGE_MAX_SIDE))
    buffer = io.BytesIO()
    image.save(buffer, format="JPEG", quality=90)
    return "data:image/jpeg;base64," + base64.b64encode(buffer.getvalue()).decode()


def clean(text: str | None) -> str:
    """Remove <think> blocks and Markdown code fences that some models add."""
    text = re.sub(r"<think>.*?</think>", "", text or "", flags=re.DOTALL).strip()
    fence = re.fullmatch(r"```[a-zA-Z]*\n(.*)\n```", text, flags=re.DOTALL)
    return fence.group(1).strip() if fence else text
