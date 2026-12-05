# ReCaLLMe

Turn a photo of your notes, a textbook page or a whiteboard into flashcards and quizzes,
with open models that run on **your own machine**. Your notes never leave your laptop.

Two ways to study, both talking to the same local service:

- **Web app**: open **http://localhost:8000**. Upload a photo of your notes (or pick a
  sample), check the text the model read, generate cards, then practise them with points,
  a daily streak and spaced repetition.
- **Mobile app** (`mobile/`, Expo / React Native): scan notes with the phone camera, turn
  them into an **interactive mind map** with "fog of war" active recall and Socratic
  questions, plus flashcards and quizzes. Runs on a phone with Expo Go or in the browser.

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

## Quick start

```bash
make install        # once: Python packages in .venv + the mobile app's npm packages
make mac            # terminal 1: the backend (or: make nvidia / make cpu, see below)
make mobile-web     # terminal 2: the mobile app in the browser  (or: make mobile for a phone)
```

Then open http://localhost:8000 for the web app. `make help` lists every command.

| You need | For |
|---|---|
| Docker | the backend |
| [Ollama](https://ollama.com) | on a Mac only: runs the models on the Apple GPU |
| Python 3.10+ | `make install`, benchmark, charts, tests |
| Node.js 18+ and npm | the mobile app |
| [Expo Go](https://expo.dev/go) on your phone | only to run the mobile app on a phone |

## Run the backend

Pick your machine:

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

No `make` (e.g. Windows)? Use the commands at the top of `docker-compose.yml`.
`make stop` stops the containers.

## Run the mobile app

The app lives in `mobile/` (Expo SDK 52, React Native). Start the backend first.

| Where | Command | Then |
|---|---|---|
| **In the browser** | `make mobile-web` | it opens in the browser and talks to `http://localhost:8000` |
| **On a phone** | `make mobile` | scan the QR code with Expo Go (phone and laptop on the same Wi-Fi). In the app, tap the status pill at the top right and set the server to the address `make mobile` prints, e.g. `http://192.168.1.23:8000` |

Without `make` (Windows PowerShell): `cd mobile`, `npm install`, then `npm run web` or
`npm start`. Find the laptop's address with `ipconfig` (Windows) or `make ip`.

| Screen | What it does | Endpoint |
|---|---|---|
| **Capture** | camera, photo library, PDF, .md or .txt | `POST /read` |
| **Mind map** | the notes as a map of concepts, laid out without overlaps | `POST /mindmap` |
| **Fog of war** | branches start locked 🔒; explain a concept from memory to unlock it, graded 🟢 / 🟡 / 🔴 with feedback | `POST /grade-recall` |
| **Socratic links** | tap a `?` on a connection for a question that links the two concepts | `POST /socratic` |
| **Cards** | flashcards (Again / Hard / Good / Easy) and multiple choice | `POST /generate` |

Study packs are saved on the phone (`AsyncStorage`), so you can keep studying in airplane
mode: without the server, recall answers are checked offline by keyword matching.

Phone can't connect? Both devices must be on the same Wi-Fi (guest and university networks
often block device-to-device traffic: use a phone hotspot), and the laptop's firewall must
allow port 8000.

## The app

| Step | What happens |
|---|---|
| **1. Your notes** | drop a photo, PDF or text file, take a photo on a phone, paste text, or click a sample |
| **2. Check the text** | the text the vision model read, editable: fix mistakes before making cards |
| **3. Make the cards** | choose how many; the deck is saved in the browser |
| **Practise** | flashcards (Again / Good / Easy) and multiple choice with explanations |
| **Decks** | cards due today, export a deck as a file to share it, import a classmate's deck |

Spaced repetition uses Leitner boxes: a card you know comes back after 1, 2, 4, 8, then
16 days; a card you miss comes back in the same session. Correct answers earn points,
and studying every day keeps the streak. Everything stays in the browser
(`localStorage`): nothing is sent anywhere except to your own model server.

## Try it from the terminal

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
| `POST /mindmap` | `{"text": "...", "max_branches": 5}` | `{"topic", "nodes": [...], "edges": [...]}` |
| `POST /grade-recall` | `{"concept", "reference_summary", "student_answer"}` | `{"mastery": "green"\|"yellow"\|"red", "feedback", "missing_point"}` |
| `POST /socratic` | `{"concept_a", "concept_b", "context"}` | `{"question", "hint"}` |

The API allows requests from any origin (CORS), so the mobile app can call it from Expo
web or from a phone.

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

## Benchmark: compare machines

Measure the whole pipeline (read -> generate -> cards or errors) on every machine, with
CPU and RAM use, and draw charts for the presentation.

Run it **on the host**, with the model server running (inside Docker you would measure
the container, not the machine):

```bash
make install-py                               # once
make bench NAME="MacBook Pro M1 Pro 32GB"     # all files in samples/
make charts                                   # charts for every machine
```

Without `make`: `python3 -m venv .venv`, activate it, `pip install -r requirements-bench.txt`,
then `python scripts/benchmark.py --name "..."` and `python scripts/benchmark_charts.py`.

| Step | What it records |
|---|---|
| machine | OS, CPU, cores, RAM, GPU, model server, models, Ollama GPU share |
| model load | first call to each model, measured apart |
| every sample file | read time, generate time, total, characters read, cards (flashcards / MCQ), errors |
| the whole run | CPU % and RAM used every 0.5 s, tagged read / generate |

Each machine adds a file to `benchmarks/results/` (commit it). `benchmark_charts.py` takes
the latest run of each machine and writes:

| Output | Shows |
|---|---|
| `benchmarks/charts/01-total-time.png` | total time per machine, split into read and generate |
| `benchmarks/charts/02-time-per-file.png` | every sample, one bar per machine; failed files hatched |
| `benchmarks/charts/03-time-by-input-type.png` | photo vs PDF vs text, read and generate |
| `benchmarks/charts/04-memory.png` | peak RAM used vs total RAM |
| `benchmarks/charts/05-cpu.png` | average and peak CPU (low CPU + fast = GPU at work) |
| `benchmarks/charts/06-results.png` | cards produced and errors |
| `benchmarks/charts/timeline-<machine>.png` | CPU and RAM over time, phases shaded |
| `benchmarks/SUMMARY.md` | every number in tables, including each error message |

Options: `--files <file> ...` to run only some files, `--count 10` cards per file,
`--repeat 3` to average several runs. The cache is always off during a benchmark.
On a Mac the GPU load itself is not measured (it needs `sudo powermetrics`); the
"Models on GPU" column in the summary shows how much of each model Ollama put on the GPU.

### Simulate smaller laptops (8 GB, 16 GB)

We don't all have small laptops, so the benchmark can run against **simulated** ones:
Ollama in a container with its memory and CPU capped, running the models on the CPU.

```bash
make sim8                     # start a simulated 8 GB laptop (first time: downloads the models)
docker compose logs -f ollama-sim8          # wait for "models ready", then Ctrl+C
make bench-sim8 MODELS=4b     # the default two models
make bench-sim8 MODELS=2b     # one small model (qwen3-vl:2b-instruct) for both steps
make sim16 && make bench-sim16 MODELS=4b    # same for 16 GB
make sim-stop
make charts && make tiers     # compare everything
```

| Simulated laptop | Memory for Ollama | Cores | Port |
|---|---|---|---|
| 8 GB | 5 GB (8 minus ~3 GB for OS, browser and app) | 4 | 11435 |
| 16 GB | 13 GB | 4 | 11436 |

What it measures and what it doesn't:

- ✅ **Whether it fits.** The memory cap is real: if the models need more, the container
  fails and the benchmark records the error (a real laptop would swap heavily instead).
- ✅ **Card and transcription quality**, which is the same on every machine for a given model.
- ✅ **Speed of a CPU-only laptop** with that many cores (compare it with a real one, e.g.
  the Windows CPU 16 GB results).
- ❌ **Not the speed of an 8 GB Mac or a laptop with a GPU**: the simulation has no GPU.

The simulated laptops use small-machine Ollama settings (8k context, KV cache q8_0, one
model loaded at a time, one request at a time). Runs use 5 files (`--quick`); add `FULL=1`
for all 16. Before running, quit the Ollama app and other heavy apps, and give Docker
Desktop enough memory (Settings → Resources: 8 GB for `sim8`, 16 GB for `sim16`).
Change the cores with `SIM_CPUS=8`.

### Which laptops can run it? (estimate, no new run)

`make tiers` reads the model memory each benchmark run recorded (`ollama ps`) and checks
it against 8, 16, 24 and 32 GB laptops, keeping ~3 GB for the OS, browser and app. It
writes `benchmarks/TIERS.md` and `benchmarks/charts/07-memory-fit.png`. It estimates
whether it fits, not speed.

From our first runs: the same two 4B models took **6.9 GB** with one Ollama setup and
**15.7 GB** with another (a longer default context window), which is the difference
between fitting a 16 GB laptop and swapping on it. Benchmark runs now also record each
model's context length and the swap used.

## Code

```
llm/config.py     settings from environment variables
llm/cache.py      disk cache: the same file or text is processed once
llm/read.py       step 1: image / PDF / text -> text
llm/generate.py   step 2: text -> cards (JSON schema, validation, dedupe)
llm/mindmap.py    mind map, recall grading and Socratic questions (mobile app)
llm/api.py        HTTP API: /health, /read, /generate, /mindmap, /grade-recall, /socratic, the web app
web/index.html    the web study app (one file, no build step)
mobile/           the mobile app (Expo / React Native), see mobile/README.md
scripts/try_llm.py  run both steps on one file from the terminal
scripts/benchmark.py         measure this machine on all samples
scripts/benchmark_charts.py  charts + summary comparing all machines
scripts/estimate_tiers.py    which RAM sizes fit each measured setup
benchmarks/       results (one file per machine run), charts and SUMMARY.md
samples/          example inputs
tests/            tests with a fake model server (no GPU needed): make test
```

Run the tests without Docker: `make install-py && make test`.
