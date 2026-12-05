"""The LLM part of notes2quiz: read notes, then generate study cards."""
from .generate import Card, generate_cards
from .read import read_file

__all__ = ["Card", "generate_cards", "read_file"]
