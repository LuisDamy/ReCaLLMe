"""All settings come from environment variables (see .env.example)."""
import os

from openai import OpenAI

LLM_BASE_URL = os.getenv("LLM_BASE_URL", "http://localhost:11434/v1")
LLM_API_KEY = os.getenv("LLM_API_KEY", "not-needed")
VISION_MODEL = os.getenv("VISION_MODEL", "qwen3-vl:4b")
TEXT_MODEL = os.getenv("TEXT_MODEL", "qwen3:4b")
LLM_TIMEOUT = float(os.getenv("LLM_TIMEOUT", "300"))
MAX_PDF_PAGES = int(os.getenv("MAX_PDF_PAGES", "20"))

client = OpenAI(base_url=LLM_BASE_URL, api_key=LLM_API_KEY, timeout=LLM_TIMEOUT)

# Ask Qwen3-style models not to "think" first: faster and cheaper.
# vLLM reads chat_template_kwargs, Ollama reads think. Servers ignore what they don't know.
NO_THINKING = {"chat_template_kwargs": {"enable_thinking": False}, "think": False}
