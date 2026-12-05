# ReCaLLMe shortcuts. Run `make help` to list them.
#
#   First time:   make install            Python + mobile packages
#   Backend:      make mac | nvidia | cpu (terminal 1, keeps running)
#   Mobile app:   make mobile-web         (terminal 2) or  make mobile  for a phone
VISION_MODEL ?= qwen3-vl:4b-instruct
TEXT_MODEL ?= qwen3:4b

# The project's virtual environment if it exists, else the system Python.
PY := $(if $(wildcard .venv/bin/python),.venv/bin/python,python3)

.DEFAULT_GOAL := help

help:     ## list the commands
	@grep -E '^[a-z0-9-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  make %-12s %s\n", $$1, $$2}'

# ---------------------------------------------------------------- install
install: install-py install-mobile  ## install everything: Python packages (.venv) and the mobile app's npm packages

install-py:   ## Python packages in .venv (for benchmark, charts and tests; the backend itself runs in Docker)
	test -d .venv || python3 -m venv .venv
	.venv/bin/pip install -q --upgrade pip
	.venv/bin/pip install -q -r requirements-bench.txt pytest httpx
	@echo "Python packages installed in .venv"

install-mobile:  ## npm packages of the mobile app (needs Node.js 18+)
	cd mobile && npm install

# ---------------------------------------------------------------- backend (http://localhost:8000)
mac:      ## backend: Ollama app on the Mac (Apple GPU), service in Docker
	ollama pull $(VISION_MODEL)
	ollama pull $(TEXT_MODEL)
	docker compose up --build

nvidia:   ## backend: everything in Docker, NVIDIA GPU
	LLM_BASE_URL=http://ollama:11434/v1 docker compose --profile nvidia up --build

cpu:      ## backend: everything in Docker, CPU only (slow)
	LLM_BASE_URL=http://ollama:11434/v1 docker compose --profile cpu up --build

stop:     ## stop the backend containers (and the simulated laptops)
	docker compose --profile nvidia --profile cpu --profile sim8 --profile sim16 down

# ---------------------------------------------------------------- mobile app (Expo)
mobile-web:  ## mobile app in the browser (Expo web), talking to http://localhost:8000
	cd mobile && npm run web

mobile:   ## mobile app on a phone: scan the QR code with Expo Go, then set the server to this laptop's IP
	@echo "In the app, tap the status pill and set the server to: http://$$(ipconfig getifaddr en0 2>/dev/null || hostname -I 2>/dev/null | awk '{print $$1}'):8000"
	cd mobile && npm start

ip:       ## this laptop's address on the Wi-Fi, for phones
	@echo "http://$$(ipconfig getifaddr en0 2>/dev/null || hostname -I 2>/dev/null | awk '{print $$1}'):8000"

mobile-check:  ## type-check the mobile app
	cd mobile && npm run typecheck

# ---------------------------------------------------------------- simulated smaller laptops (benchmark)
# MODELS=4b: qwen3-vl:4b-instruct reads, qwen3:4b writes (the default setup)
# MODELS=2b: qwen3-vl:2b-instruct for both steps (one small model)
MODELS ?= 4b
SIM_CPUS ?= 4
ifeq ($(MODELS),2b)
SIM_VISION := qwen3-vl:2b-instruct
SIM_TEXT := qwen3-vl:2b-instruct
else
SIM_VISION := qwen3-vl:4b-instruct
SIM_TEXT := qwen3:4b
endif
SIM_FILES := $(if $(FULL),,--quick)

sim8:     ## start a simulated 8 GB laptop (CPU only); the first time it downloads the models
	SIM_CPUS=$(SIM_CPUS) docker compose --profile sim8 up -d ollama-sim8
	@echo "Wait for 'models ready':  docker compose logs -f ollama-sim8"

sim16:    ## start a simulated 16 GB laptop (CPU only)
	SIM_CPUS=$(SIM_CPUS) docker compose --profile sim16 up -d ollama-sim16
	@echo "Wait for 'models ready':  docker compose logs -f ollama-sim16"

bench-sim8:   ## benchmark the simulated 8 GB laptop: make bench-sim8 MODELS=4b|2b  (FULL=1 for all files)
	LLM_BASE_URL=http://localhost:11435/v1 VISION_MODEL=$(SIM_VISION) TEXT_MODEL=$(SIM_TEXT) PARALLEL_CALLS=1 \
	$(PY) scripts/benchmark.py --name "Simulated 8GB laptop, CPU, $(MODELS)" --sim-ram 8 --sim-cpus $(SIM_CPUS) \
		--container recallme-sim8 $(SIM_FILES)

bench-sim16:  ## benchmark the simulated 16 GB laptop: make bench-sim16 MODELS=4b|2b  (FULL=1 for all files)
	LLM_BASE_URL=http://localhost:11436/v1 VISION_MODEL=$(SIM_VISION) TEXT_MODEL=$(SIM_TEXT) PARALLEL_CALLS=1 \
	$(PY) scripts/benchmark.py --name "Simulated 16GB laptop, CPU, $(MODELS)" --sim-ram 16 --sim-cpus $(SIM_CPUS) \
		--container recallme-sim16 $(SIM_FILES)

sim-stop:     ## stop the simulated laptops
	docker compose rm -sf ollama-sim8 ollama-sim16

tiers:    ## estimate which RAM sizes fit each measured setup -> benchmarks/TIERS.md + chart
	$(PY) scripts/estimate_tiers.py

# ---------------------------------------------------------------- try the pipeline (backend running)
try:      ## read + generate for one file, e.g. make try FILE=samples/notes/03-lambda-architecture.jpg COUNT=6
	docker compose exec llm python scripts/try_llm.py $(or $(FILE),samples/demo/lambda-quick.jpg) --count $(or $(COUNT),6)

demo:     ## the fastest real example: one small photo of handwritten notes, 5 cards
	docker compose exec llm python scripts/try_llm.py samples/demo/lambda-quick.jpg --count 5

warmup:   ## run every sample once so a live demo answers instantly from the cache
	for f in samples/demo/lambda-quick.jpg samples/notes/*.jpg samples/pdf/pipeline-slides.pdf; do \
		docker compose exec llm python scripts/try_llm.py $$f --count 6 > /dev/null && echo "ready: $$f"; \
	done

clear-cache:  ## forget cached results
	rm -rf .cache

# ---------------------------------------------------------------- benchmark and tests (run on the host)
bench:    ## benchmark THIS machine on all samples, e.g. make bench NAME="MacBook Pro M1 Pro 32GB"
	$(PY) scripts/benchmark.py --name "$(NAME)"

charts:   ## comparison charts + benchmarks/SUMMARY.md from all machines' results
	$(PY) scripts/benchmark_charts.py

test:     ## backend unit tests, no model needed
	$(PY) -m pytest -q

.PHONY: help install install-py install-mobile mac nvidia cpu stop mobile-web mobile ip mobile-check \
        sim8 sim16 bench-sim8 bench-sim16 sim-stop tiers try demo warmup clear-cache bench charts test
