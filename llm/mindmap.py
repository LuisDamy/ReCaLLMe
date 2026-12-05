"""Mind map generation, Fog-of-War active recall grading, and Socratic edge prompts."""
import json
import math
import re
from concurrent.futures import ThreadPoolExecutor
from typing import Literal

from pydantic import BaseModel, Field

from . import cache
from .config import NO_THINKING, PARALLEL_CALLS, TEXT_MODEL, client
from .generate import pick_chunks, split_text
from .read import clean


class MindMapNode(BaseModel):
    id: str
    title: str
    summary: str
    parent: str | None = None
    level: int = 0


class MindMapEdge(BaseModel):
    id: str
    source: str
    target: str
    relation: str = ""


class MindMap(BaseModel):
    topic: str
    nodes: list[MindMapNode]
    edges: list[MindMapEdge]


class RecallGrade(BaseModel):
    mastery: Literal["green", "yellow", "red"]
    feedback: str
    missing_point: str = ""


class SocraticResponse(BaseModel):
    question: str
    hint: str = ""


MINDMAP_SCHEMA = {
    "type": "object",
    "properties": {
        "central_topic": {"type": "string"},
        "branches": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "concept": {"type": "string"},
                    "summary": {"type": "string"},
                    "relation": {"type": "string"},
                    "subconcepts": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "concept": {"type": "string"},
                                "summary": {"type": "string"},
                                "relation": {"type": "string"},
                            },
                            "required": ["concept", "summary", "relation"],
                        },
                    },
                },
                "required": ["concept", "summary", "relation", "subconcepts"],
            },
        },
    },
    "required": ["central_topic", "branches"],
}

RECALL_SCHEMA = {
    "type": "object",
    "properties": {
        "mastery": {"type": "string", "enum": ["green", "yellow", "red"]},
        "feedback": {"type": "string"},
        "missing_point": {"type": "string"},
    },
    "required": ["mastery", "feedback", "missing_point"],
}

SOCRATIC_SCHEMA = {
    "type": "object",
    "properties": {
        "question": {"type": "string"},
        "hint": {"type": "string"},
    },
    "required": ["question", "hint"],
}

MINDMAP_SYSTEM = """You convert a student's study notes into a structured hierarchical mind map.
Rules:
- Use ONLY concepts and facts from the notes. Never invent facts.
- Match the language of the notes (Spanish if Spanish, English if English).
- Keep concept titles concise (2-5 words) and summaries clear (12-28 words).
- "relation" is a short verb phrase (2-5 words) explaining how the child connects to its parent.
- Include 1 to 3 subconcepts per branch when the notes support them.
Answer with JSON only."""

RECALL_SYSTEM = """You grade a student's active-recall explanation against the reference summary.
Rules:
- Respond in the same language used by the student (or the reference if the answer is very short).
- "green": accurate and covers the core idea (paraphrasing and synonyms count as green).
- "yellow": partially right, vague, or missing an important part.
- "red": incorrect, off-topic, or "I don't know".
- Keep "feedback" encouraging and concise (1-2 short sentences, max 25 words).
- Set "missing_point" to "" when mastery is "green", otherwise state the key missing idea in under 15 words.
Answer with JSON only."""

SOCRATIC_SYSTEM = """You are a Socratic tutor helping a student connect two concepts in a mind map.
Rules:
- Ask ONE short, thought-provoking question (max 22 words) that makes the student explain how Concept A causes, enables, contrasts with, or relates to Concept B.
- Provide a brief "hint" (max 18 words) nudging them in the right direction without giving away the full answer.
- Match the language of the concepts/context.
Answer with JSON only."""


def _parse_json_dict(raw: str | None) -> dict:
    text = clean(raw)
    match = re.search(r"\{.*\}", text, flags=re.DOTALL)
    try:
        data = json.loads(match.group(0) if match else text)
        return data if isinstance(data, dict) else {}
    except (json.JSONDecodeError, AttributeError):
        return {}


def _branches_for_chunk(chunk: str, branch_budget: int) -> dict:
    prompt = (
        f"Extract {branch_budget} key branches (each with 1-3 subconcepts) for a study mind map.\n\n"
        f"NOTES:\n{chunk}"
    )
    response = client.chat.completions.create(
        model=TEXT_MODEL,
        messages=[
            {"role": "system", "content": MINDMAP_SYSTEM},
            {"role": "user", "content": prompt},
        ],
        temperature=0.3,
        max_tokens=3072,
        response_format={
            "type": "json_schema",
            "json_schema": {"name": "mindmap", "schema": MINDMAP_SCHEMA},
        },
        extra_body=NO_THINKING,
    )
    return _parse_json_dict(response.choices[0].message.content)


def generate_mindmap(text: str, max_branches: int = 5) -> MindMap:
    """Build a normalized, non-colliding hierarchical mind map from study notes."""
    max_branches = max(2, min(max_branches, 8))
    name = "mindmap-" + cache.key(text, max_branches, TEXT_MODEL)
    cached = cache.get(name)
    if cached is not None:
        return MindMap(**cached)

    max_chunks = max(1, math.ceil(max_branches / 3))
    chunks = pick_chunks(split_text(text), max_chunks)
    per_chunk = max(2, math.ceil(max_branches / len(chunks)))

    with ThreadPoolExecutor(max_workers=max(1, PARALLEL_CALLS)) as pool:
        chunk_maps = list(pool.map(lambda c: _branches_for_chunk(c, per_chunk), chunks))

    topic = next(
        (m.get("central_topic", "").strip() for m in chunk_maps if str(m.get("central_topic", "")).strip()),
        "Study Notes",
    )

    nodes: list[MindMapNode] = [
        MindMapNode(
            id="root",
            title=topic,
            summary="Central topic connecting all key branches from your study notes.",
            parent=None,
            level=0,
        )
    ]
    edges: list[MindMapEdge] = []
    seen_titles = {re.sub(r"\W+", " ", topic.lower()).strip()}

    branch_index = 0
    for cmap in chunk_maps:
        raw_branches = cmap.get("branches", [])
        if not isinstance(raw_branches, list):
            continue
        for branch in raw_branches:
            if branch_index >= max_branches or not isinstance(branch, dict):
                break
            b_title = str(branch.get("concept", "")).strip()
            b_summary = str(branch.get("summary", "")).strip()
            b_rel = str(branch.get("relation", "")).strip()
            norm_b = re.sub(r"\W+", " ", b_title.lower()).strip()
            if not b_title or not b_summary or norm_b in seen_titles:
                continue

            seen_titles.add(norm_b)
            branch_index += 1
            b_id = f"b{branch_index}"
            nodes.append(MindMapNode(id=b_id, title=b_title, summary=b_summary, parent="root", level=1))
            edges.append(MindMapEdge(id=f"e_root_{b_id}", source="root", target=b_id, relation=b_rel))

            subconcepts = branch.get("subconcepts", [])
            if not isinstance(subconcepts, list):
                continue
            sub_index = 0
            for sub in subconcepts[:4]:
                if isinstance(sub, str):
                    s_title, s_summary, s_rel = sub.strip(), b_summary, ""
                elif isinstance(sub, dict):
                    s_title = str(sub.get("concept", "")).strip()
                    s_summary = str(sub.get("summary", "")).strip() or b_summary
                    s_rel = str(sub.get("relation", "")).strip()
                else:
                    continue

                norm_s = re.sub(r"\W+", " ", s_title.lower()).strip()
                if not s_title or norm_s in seen_titles:
                    continue
                seen_titles.add(norm_s)
                sub_index += 1
                s_id = f"{b_id}_s{sub_index}"
                nodes.append(MindMapNode(id=s_id, title=s_title, summary=s_summary, parent=b_id, level=2))
                edges.append(MindMapEdge(id=f"e_{b_id}_{s_id}", source=b_id, target=s_id, relation=s_rel))

    result = MindMap(topic=topic, nodes=nodes, edges=edges)
    if len(result.nodes) > 1:
        cache.put(name, result.model_dump())
    return result


def grade_recall(concept: str, reference_summary: str, student_answer: str) -> RecallGrade:
    """Evaluate a student's active-recall attempt for Fog-of-War node unlocking."""
    trimmed = student_answer.strip()
    if not trimmed:
        return RecallGrade(
            mastery="red",
            feedback="Write what you remember about this concept to unlock it.",
            missing_point=reference_summary[:100],
        )

    prompt = (
        f"Concept: {concept.strip()}\n"
        f"Reference summary: {reference_summary.strip()}\n"
        f"Student recall: {trimmed}"
    )
    response = client.chat.completions.create(
        model=TEXT_MODEL,
        messages=[
            {"role": "system", "content": RECALL_SYSTEM},
            {"role": "user", "content": prompt},
        ],
        temperature=0.2,
        max_tokens=300,
        response_format={
            "type": "json_schema",
            "json_schema": {"name": "recall_grade", "schema": RECALL_SCHEMA},
        },
        extra_body=NO_THINKING,
    )
    data = _parse_json_dict(response.choices[0].message.content)
    mastery = str(data.get("mastery", "yellow")).lower().strip()
    if mastery not in ("green", "yellow", "red"):
        mastery = "yellow"
    feedback = str(data.get("feedback", "")).strip() or "Good effort—review the reference summary to sharpen details."
    missing = str(data.get("missing_point", "")).strip()
    if mastery == "green":
        missing = ""
    return RecallGrade(mastery=mastery, feedback=feedback, missing_point=missing)


def socratic_connection(concept_a: str, concept_b: str, context: str = "") -> SocraticResponse:
    """Generate a short Socratic question probing the relationship between two linked concepts."""
    a, b, ctx = concept_a.strip(), concept_b.strip(), context.strip()
    name = "socratic-" + cache.key(a, b, ctx, TEXT_MODEL)
    cached = cache.get(name)
    if cached is not None:
        return SocraticResponse(**cached)

    prompt = f"Concept A: {a}\nConcept B: {b}"
    if ctx:
        prompt += f"\nContext: {ctx}"

    response = client.chat.completions.create(
        model=TEXT_MODEL,
        messages=[
            {"role": "system", "content": SOCRATIC_SYSTEM},
            {"role": "user", "content": prompt},
        ],
        temperature=0.5,
        max_tokens=220,
        response_format={
            "type": "json_schema",
            "json_schema": {"name": "socratic", "schema": SOCRATIC_SCHEMA},
        },
        extra_body=NO_THINKING,
    )
    data = _parse_json_dict(response.choices[0].message.content)
    question = str(data.get("question", "")).strip() or f"How does {a} directly influence or relate to {b}?"
    hint = str(data.get("hint", "")).strip()
    result = SocraticResponse(question=question, hint=hint)
    cache.put(name, result.model_dump())
    return result
