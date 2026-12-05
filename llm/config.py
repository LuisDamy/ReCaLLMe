"""All settings come from environment variables (see .env.example)."""
import os

from openai import OpenAI

LLM_BASE_URL = os.getenv("LLM_BASE_URL", "http://localhost:11434/v1")
LLM_API_KEY = os.getenv("LLM_API_KEY", "not-needed")
VISION_MODEL = os.getenv("VISION_MODEL", "qwen3-vl:4b-instruct")
TEXT_MODEL = os.getenv("TEXT_MODEL", "qwen3:4b")
LLM_TIMEOUT = float(os.getenv("LLM_TIMEOUT", "300"))
MAX_PDF_PAGES = int(os.getenv("MAX_PDF_PAGES", "100"))   # pages with real text are instant
MAX_SCANNED_PAGES = int(os.getenv("MAX_SCANNED_PAGES", "10"))  # each one is a vision-model call
IMAGE_MAX_SIDE = int(os.getenv("IMAGE_MAX_SIDE", "1280"))  # smaller image = fewer tokens = faster
CARDS_PER_CALL = int(os.getenv("CARDS_PER_CALL", "5"))  # long notes: at most count/5 model calls
PARALLEL_CALLS = int(os.getenv("PARALLEL_CALLS", "2"))  # model calls sent at the same time
CACHE_DIR = os.getenv("CACHE_DIR", ".cache")  # empty = no cache

client = OpenAI(base_url=LLM_BASE_URL, api_key=LLM_API_KEY, timeout=LLM_TIMEOUT)

# Ask Qwen3-style models not to "think" first: thinking can make a call 5-10x slower.
# vLLM reads chat_template_kwargs; Ollama reads reasoning_effort on its OpenAI API.
NO_THINKING = {"chat_template_kwargs": {"enable_thinking": False}}
if ":11434" in LLM_BASE_URL:  # Ollama (vLLM would reject reasoning_effort="none")
    NO_THINKING["reasoning_effort"] = "none"
