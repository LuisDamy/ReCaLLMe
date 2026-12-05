# ReCaLLMe Mobile & Web UI (Expo / React Native)

Offline-first React Native (Expo) study companion connected to the local **ReCaLLMe** FastAPI + Ollama/vLLM service.

## Features
- **Scan / Import (`POST /read`):** Capture whiteboard/handwritten photos with the camera, pick images (`JPG/PNG/HEIC`), or upload `PDF / .md / .txt` study notes.
- **Interactive Mind Map (`POST /mindmap`):** Automatic non-overlapping hierarchical layout rendered with `react-native-svg`.
- **Fog of War Active Recall (`POST /grade-recall`):** Child branches start locked/blurred (`🔒`). Explain what you recall to unlock nodes with color-coded mastery (`🟢 Green`, `🟡 Yellow`, `🔴 Red`) and targeted feedback.
- **Socratic Connections (`POST /socratic`):** Tap any `?` connector pill along an edge to receive a Socratic question linking Concept A and Concept B.
- **Flashcards & MCQ Quiz (`POST /generate`):** Practice flashcards with self-rating (`Again / Hard / Good / Easy`) and multiple-choice questions with explanations and streak tracking.
- **Airplane Mode Ready:** Generated study packs are cached locally in `AsyncStorage`, including an automatic offline recall evaluator when the backend is unreachable.

## Quick Start (PowerShell)

1. **Rebuild/restart the backend** (so the new `/mindmap`, `/grade-recall`, `/socratic` endpoints + CORS are active):
   ```powershell
   cd C:\Users\marco\OneDrive\Escritorio\Polito\hackaton\ReCaLLMe
   $env:LLM_BASE_URL = "http://ollama:11434/v1"
   docker compose --profile nvidia up --build
   ```
   *(Or `--profile cpu` if running on CPU).*

2. **Install & launch the React Native app** (in a second terminal):
   ```powershell
   cd C:\Users\marco\OneDrive\Escritorio\Polito\hackaton\ReCaLLMe\mobile
   npm install
   npm run web
   ```
   - **Web:** Opens directly in your browser talking to `http://localhost:8000`.
   - **Phone (Expo Go):** Run `npm start`, scan the QR code with Expo Go, tap the top-right status pill in the app, and set the endpoint URL to `http://<YOUR_PC_LAN_IP>:8000` (find your IP with `ipconfig`).
