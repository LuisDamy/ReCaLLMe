# ReCaLLMe

Turn a photo of your notes, a textbook page or a whiteboard into flashcards and quizzes,
with open models that run on **your own machine**. Your notes never leave your laptop.

This repo is the **LLM part**: it reads notes and generates study cards. The study app
(spaced repetition, points, sharing) will be built on top of it.

```
 📷 photo / 📄 PDF / ✏️ text
            │
            ▼
   1. READ      vision model (qwen3-vl:4b) transcribes images and scanned pages
            │   PDFs with real text and .txt/.md files skip the model
            ▼
   2. GENERATE  text model (qwen3:4b) writes flashcards + multiple-choice questions
            │   as JSON in a fixed format, then bad and duplicate cards are dropped
            ▼
       🃏 cards
            ▲
            │  OpenAI-compatible API  (LLM_BASE_URL)
   ┌────────┴──────────────────────────────────────────────────────────┐
   │ Ollama on a Mac (Apple GPU) · NVIDIA (CUDA) · CPU · LM Studio · vLLM │
   └────────────────────────────────────────────────────────────────────┘
```

## Run it

You need Docker. Pick your machine:

| Machine | Command | What runs where |
|---|---|---|
| **Mac** (M1/M2/M3…) | install [Ollama](https://ollama.com), then `make mac` | Ollama on the Mac (Apple GPU), service in Docker |
| **Linux / Windows + NVIDIA** | `make nvidia` | everything in Docker, on the GPU (needs the NVIDIA Container Toolkit) |
| **Any machine, no GPU** | `make cpu` | everything in Docker, on the CPU (slow) |
| **Another server** (LM Studio, vLLM, Colab…) | set `LLM_BASE_URL` in `.env`, then `docker compose up --build` | your choice |

> Why not Ollama in Docker on a Mac? Docker on macOS cannot use the Apple GPU, so it would
> run on the CPU only. The Ollama app uses the GPU and is much faster.

The first start downloads the two models (about 6 GB in total). With Docker profiles this
happens inside the `ollama` container; follow it with `docker compose logs -f`.

No `make`? Use the commands at the top of `docker-compose.yml`.

## Try it

With the service running, in another terminal:

```bash
make try FILE=samples/notes.png        # handwritten-style notes (image)
make try FILE=samples/notes-scan.pdf   # scanned PDF -> vision model
make try FILE=samples/notes.pdf        # PDF with text -> no vision model needed
make try FILE=samples/notes.md         # plain text
```

It prints the text that was read, then the cards, with timings. To try your own photo,
put it in `samples/` and rebuild (`docker compose up --build`).

Or call the API (docs at http://localhost:8000/docs):

```bash
curl localhost:8000/health
curl -F file=@samples/notes.png localhost:8000/read
curl -H 'Content-Type: application/json' \
     -d '{"text": "Chlorophyll absorbs red and blue light.", "count": 4}' \
     localhost:8000/generate
```

| Endpoint | Input | Output |
|---|---|---|
| `GET /health` | | is the model server reachable, are the models there |
| `POST /read` | a file: image (jpg, png, webp, heic…), pdf, txt, md | `{"text": "..."}` |
| `POST /generate` | `{"text": "...", "count": 10}` | `{"cards": [...]}` |

### Insomnia

Import `insomnia/ReCaLLMe.insomnia.json` in [Insomnia](https://insomnia.rest)
(**Import → From File**). It has every endpoint, ready-made examples, the expected error
cases, and direct calls to the model server for debugging. For the `/read` requests,
click the `file` field and pick a file from `samples/`. Switch to the
**Laptop over Wi-Fi** environment to call the service from another device.

A card looks like this:

```json
{"type": "mcq", "question": "Which enzyme fixes CO2?", "answer": "RuBisCO",
 "options": ["RuBisCO", "Amylase", "ATP synthase", "Lipase"],
 "explanation": "RuBisCO fixes CO2 in the Calvin cycle."}
```

`type` is `flashcard` (question and answer, no options) or `mcq` (4 options, one correct).

## Settings

Copy `.env.example` to `.env`:

| Variable | Default | Meaning |
|---|---|---|
| `LLM_BASE_URL` | `http://host.docker.internal:11434/v1` | the model server |
| `VISION_MODEL` | `qwen3-vl:4b` | reads images; try `qwen3-vl:8b` for messy handwriting |
| `TEXT_MODEL` | `qwen3:4b` | writes the cards; try `qwen3:8b` for better cards |
| `LLM_API_KEY` | `not-needed` | only for servers that need a key |

## Code

```
llm/config.py     settings from environment variables
llm/read.py       step 1: image / PDF / text -> text
llm/generate.py   step 2: text -> cards (JSON schema, validation, dedupe)
llm/api.py        HTTP API: /health, /read, /generate
scripts/try_llm.py  run both steps on one file from the terminal
samples/          example inputs
tests/            tests with a fake model server (no GPU needed): make test
```

Run the tests without Docker: `pip install -r requirements.txt pytest httpx && make test`.
