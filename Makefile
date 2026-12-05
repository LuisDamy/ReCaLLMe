# Shortcuts. Run `make mac`, `make nvidia` or `make cpu`.
VISION_MODEL ?= qwen3-vl:4b-instruct
TEXT_MODEL ?= qwen3:4b

mac:      ## Ollama app on the Mac (Apple GPU), service in Docker
	ollama pull $(VISION_MODEL)
	ollama pull $(TEXT_MODEL)
	docker compose up --build

nvidia:   ## everything in Docker, NVIDIA GPU
	LLM_BASE_URL=http://ollama:11434/v1 docker compose --profile nvidia up --build

cpu:      ## everything in Docker, CPU only (slow)
	LLM_BASE_URL=http://ollama:11434/v1 docker compose --profile cpu up --build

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

test:     ## unit tests, no model needed
	python -m pytest -q

.PHONY: mac nvidia cpu try demo warmup clear-cache test
