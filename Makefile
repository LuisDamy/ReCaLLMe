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

try:      ## read and generate cards for a sample, e.g. make try FILE=samples/notes.png
	docker compose exec llm python scripts/try_llm.py $(or $(FILE),samples/notes.png)

test:     ## unit tests, no model needed
	python -m pytest -q

.PHONY: mac nvidia cpu try test
