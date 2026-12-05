# Which laptops can run it? (estimate)

Estimated from the model memory Ollama reported in each benchmark run (`ollama ps`),
plus 3 GB for the OS, browser and app. *fits*: under 90% of RAM;
*tight*: under 100%, expect some swapping; *swaps*: does not fit, heavy swapping or a crash.
Speed is not estimated here.

| Configuration (benchmark run) | Models as loaded | Both at once | One at a time | 8 GB | 16 GB | 24 GB | 32 GB |
|---|---|---|---|---|---|---|---|
| **Ubuntu AMD 9900X - 32GB** | qwen3:4b 3.19 GB, qwen3-vl:4b-instruct 3.57 GB | 6.76 GB | 3.57 GB | ❌ swaps · one at a time: ✅ fits | ✅ fits | ✅ fits | ✅ fits |
| **MacBook Air M5 24gb** | qwen3:4b 3.18 GB, qwen3-vl:4b-instruct 3.72 GB | 6.9 GB | 3.72 GB | ❌ swaps · one at a time: ✅ fits | ✅ fits | ✅ fits | ✅ fits |
| **MacBook Pro M1 Pro 32GB** | qwen3:4b 7.56 GB, qwen3-vl:4b-instruct 8.09 GB | 15.65 GB | 8.09 GB | ❌ swaps | ❌ swaps · one at a time: ✅ fits | ✅ fits | ✅ fits |

*One at a time* = start Ollama with `OLLAMA_MAX_LOADED_MODELS=1`: it unloads the vision
model before loading the text model (slower: a reload per step), or use one model for both steps.

![memory fit](charts/07-memory-fit.png)
