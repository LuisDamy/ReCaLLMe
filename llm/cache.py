"""A tiny disk cache: the same file (or text) with the same model is only processed once.

Run a sample once before a demo, and the next run answers instantly.
Delete the cache folder (or set CACHE_DIR to an empty value) to turn it off.
"""
import hashlib
import json
from pathlib import Path

from .config import CACHE_DIR


def key(*parts) -> str:
    digest = hashlib.sha256()
    for part in parts:
        digest.update(part if isinstance(part, bytes) else str(part).encode())
        digest.update(b"\0")
    return digest.hexdigest()


def get(name: str):
    if not CACHE_DIR:
        return None
    path = Path(CACHE_DIR) / f"{name}.json"
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return None


def put(name: str, value) -> None:
    if not CACHE_DIR:
        return
    try:
        folder = Path(CACHE_DIR)
        folder.mkdir(parents=True, exist_ok=True)
        (folder / f"{name}.json").write_text(json.dumps(value))
    except OSError:
        pass  # a cache that cannot be written is not an error
