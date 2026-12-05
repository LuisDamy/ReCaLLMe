# ReCaLLMe

Turn a photo of your notes, a textbook page or a whiteboard into flashcards and quizzes,
with open models that run on **your own machine**. Your notes never leave your laptop.

This repo is the **LLM part**: it reads notes and generates study cards. The study app
(spaced repetition, points, sharing) will be built on top of it.

```
 📷 photo / 📄 PDF / ✏️ text
            │
            ▼
   1. READ      vision model (qwen3-vl:4b-instruct) transcribes images and scanned pages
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

The first start downloads the two models (about 6 GB in total). Copy the settings file
once with `cp .env.example .env` (optional: without it the defaults are used). With Docker profiles this
happens inside the `ollama` container; follow it with `docker compose logs -f`.

No `make`? Use the commands at the top of `docker-compose.yml`.

## Try it

With the service running, in another terminal:

```bash
make demo                                                    # fastest real example: 1 small photo, 5 cards
make try FILE=samples/notes/06-rule-based-classification.jpg # a full notebook page
make try FILE=samples/pdf/pipeline-slides.pdf COUNT=10       # 87 slides, no vision model needed
make try FILE=samples/demo/photosynthesis.md                 # plain text, the fastest
```

It prints the text that was read, then the cards, with timings. To try your own photo,
put it in `samples/`: the folder is shared with the container, so no rebuild is needed.

### Samples

| Folder | What | Speed |
|---|---|---|
| `samples/demo/` | `lambda-quick.jpg`: one short page of handwritten notes, made small for speed. `photosynthesis.*`: the same synthetic notes as image, PDF, scanned PDF and Markdown | fastest |
| `samples/notes/` | 8 real handwritten notebook pages (big data, data mining, data warehouses), upright and resized | ~1 vision call each |
| `samples/pdf/` | `pipeline-slides.pdf` (87 lecture slides), `cnts-quiz.pdf` and `cnts-quiz-extra.pdf` (exam question banks) | no vision model |

> The slides and question banks are course material: if this repo is public, check that
> you may share them, or remove them from `samples/pdf/`.

### Before a live demo

Run `make warmup` once. It processes every sample and keeps the results in `.cache/`, so
during the pitch each sample answers instantly. `make clear-cache` forgets them.

Or call the API (docs at http://localhost:8000/docs):

```bash
curl localhost:8000/health
curl -F file=@samples/demo/lambda-quick.jpg localhost:8000/read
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

Copy `.env.example` to `.env` and edit it. After a change, restart with `docker compose up`
(no rebuild needed).

| Variable | Default | Meaning |
|---|---|---|
| `LLM_BASE_URL` | `http://host.docker.internal:11434/v1` | the model server |
| `LLM_API_KEY` | `not-needed` | only for servers that need a key |
| `LLM_TIMEOUT` | `300` | seconds to wait for one model answer |
| `VISION_MODEL` | `qwen3-vl:4b-instruct` | reads images; `qwen3-vl:2b-instruct` is faster, `qwen3-vl:8b-instruct` better on messy handwriting |
| `TEXT_MODEL` | `qwen3:4b` | writes the cards; `qwen3:8b` for better cards |
| `IMAGE_MAX_SIDE` | `1280` | longest side of an image sent to the vision model, in pixels; lower is faster |
| `MAX_PDF_PAGES` | `100` | PDF pages read at most (pages with real text are instant) |
| `MAX_SCANNED_PAGES` | `10` | scanned PDF pages sent to the vision model at most (each one is slow) |
| `CARDS_PER_CALL` | `5` | long notes: one model call per this many cards |
| `PARALLEL_CALLS` | `2` | model calls sent at the same time |

A new model must be downloaded first, e.g. `ollama pull qwen3-vl:2b-instruct`.

## Speed

Reading an image is the slow step: each photo is one vision-model call. To keep it fast:

- **Check the GPU is used:** while a request runs, `ollama ps` should show `100% GPU`.
- **Use `-instruct` vision models.** The plain `qwen3-vl` tags can "think" before
  answering, which is several times slower. For the text model, the service already
  turns thinking off.
- **The first request after a while is slower:** Ollama loads the model into memory.
  Keep it loaded longer with `OLLAMA_KEEP_ALIVE=30m` (set it before starting Ollama).
- **Lower `IMAGE_MAX_SIDE`**, or switch to `qwen3-vl:2b-instruct`.
- **Rotate sideways photos before uploading**: the model reads upright text better.
- In Insomnia, raise **Preferences → Request timeout** (e.g. 300000 ms) for photos.

Generating cards is fast even for long documents: for 10 cards only 2 parts of the text,
spread from start to end, go to the model (`CARDS_PER_CALL`), 2 at a time
(`PARALLEL_CALLS`; for real parallelism start Ollama with `OLLAMA_NUM_PARALLEL=2`).
The same file or text is never processed twice: results are cached in `.cache/`.

Requests run in parallel: a slow photo does not block other requests.

## Code

```
llm/config.py     settings from environment variables
llm/cache.py      disk cache: the same file or text is processed once
llm/read.py       step 1: image / PDF / text -> text
llm/generate.py   step 2: text -> cards (JSON schema, validation, dedupe)
llm/api.py        HTTP API: /health, /read, /generate
scripts/try_llm.py  run both steps on one file from the terminal
samples/          example inputs
tests/            tests with a fake model server (no GPU needed): make test
```

Run the tests without Docker: `pip install -r requirements.txt pytest httpx && make test`.
