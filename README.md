# 🔥 ClipForge — AI Video Clipper & Editor
### 100% Free · Fully Local · No API Keys Needed

OpusClip + AutoClipper + CapCut — combined, running entirely on your machine.

---

## 🆓 Why It's Free

| Component | Tool | Cost |
|-----------|------|------|
| AI clip analysis | **Ollama + Llama 3.2** (local LLM) | **Free** |
| Transcription | **OpenAI Whisper** (runs locally) | **Free** |
| Video download | **yt-dlp** | **Free** |
| Video processing | **FFmpeg** | **Free** |
| Backend | **FastAPI (Python)** | **Free** |
| Frontend | **React + Vite + Tailwind** | **Free** |

Zero cloud costs. Zero API keys. Everything runs on your machine.

---

## 📋 Prerequisites

### 1. FFmpeg (video processing)
```bash
# Ubuntu/Debian
sudo apt install ffmpeg

# macOS
brew install ffmpeg

# Windows — download from https://ffmpeg.org/download.html, add to PATH
```

### 2. Node.js v18+ (frontend)
Download from https://nodejs.org

### 3. Python 3.10+ (backend)
Download from https://python.org

> **Ollama is installed automatically** by `start.sh` on Linux/Mac.
> Windows users: download from https://ollama.com/download

---

## 🚀 Quick Start

### Terminal 1 — Backend
```bash
cd clipforge/backend
bash start.sh
```

This script automatically:
- Installs Ollama (free local LLM runtime)
- Downloads `llama3.2` model (~2GB, one time only)
- Installs Python packages (Whisper, FastAPI, yt-dlp)
- Starts the API on http://localhost:8000

### Terminal 2 — Frontend
```bash
cd clipforge/frontend
npm install
npm run dev
```

Open **http://localhost:5173** — you're live.

---

## 🎬 Features

### Auto Clipper
- Upload any video (MP4, MOV, MKV, AVI, WebM)
- OR paste any YouTube URL
- **Llama 3.2** analyzes transcript → scores moments by virality
- **Whisper** transcribes locally (tiny/base/small)
- **FFmpeg** cuts clips + burns captions
- Configurable: clip count, min/max duration, caption style

### CapCut-Grade Editor
| Feature | Details |
|---------|---------|
| **Timeline** | Seekable scrubber with trim in/out handles |
| **Trim** | Precise start/end with live duration preview |
| **Speed** | 0.25x → 4x with audio tempo correction |
| **Brightness** | -1.0 to +1.0 |
| **Contrast** | 0.5x to 2.0x |
| **Saturation** | 0 (B&W) to 3.0 |
| **Vignette** | Toggle |
| **Flip** | Horizontal mirror |
| **Zoom/Crop** | 1x to 3x |
| **Filter Presets** | Vivid, Cinematic, Warm, Cold, B&W, Fade, Drama, Retro |
| **Aspect Ratio** | Original · 9:16 TikTok/Reels · 16:9 YouTube · 1:1 · 4:5 |
| **Volume** | 0% to 200%, mute toggle |
| **Captions** | Burn into video on export + .srt download |
| **Undo/Redo** | Full history stack |
| **Real-time preview** | CSS filter preview before export |
| **Export** | FFmpeg renders all edits server-side |

---

## 📁 Project Structure

```
clipforge/
├── backend/
│   ├── main.py              # FastAPI app + full pipeline
│   ├── editor_routes.py     # /api/editor/* endpoints
│   ├── services/
│   │   ├── analyzer.py      # Ollama/Llama3.2 transcript analysis
│   │   ├── clipper.py       # FFmpeg cut + edit + caption burn
│   │   ├── downloader.py    # yt-dlp YouTube downloader
│   │   └── transcriber.py   # Whisper local transcription
│   ├── workspace/           # Temp source videos
│   ├── outputs/             # Generated & edited clips
│   ├── requirements.txt
│   └── start.sh             # One-command setup + launch
└── frontend/
    ├── src/
    │   ├── pages/
    │   │   ├── HomePage.tsx    # Upload + YouTube + settings + progress
    │   │   ├── ClipsPage.tsx   # Clip grid with inline preview
    │   │   ├── EditorPage.tsx  # CapCut-style editor
    │   │   └── HistoryPage.tsx # Session job history
    │   ├── components/
    │   │   ├── Layout.tsx
    │   │   └── JobProgress.tsx
    │   └── lib/
    │       ├── store.ts        # Zustand global state + undo/redo
    │       └── api.ts          # Axios API client
    └── package.json
```

---

## 🔧 Changing the AI Model

Edit `backend/services/analyzer.py` line 5:

```python
OLLAMA_MODEL = "llama3.2"    # default — good balance
# OLLAMA_MODEL = "mistral"   # alternative — slightly faster
# OLLAMA_MODEL = "llama3.1"  # larger, better reasoning
# OLLAMA_MODEL = "gemma2"    # Google's model, also free
```

To download a different model:
```bash
ollama pull mistral
ollama pull llama3.1
ollama pull gemma2
```

---

## ⚠️ Notes

- **Jobs reset** when backend restarts (in-memory only). Add SQLite for persistence.
- **Whisper first run** downloads the model: ~74MB (tiny), ~140MB (base), ~460MB (small).
- **Llama3.2 first run** downloads ~2GB (one time only, cached locally).
- **Large videos** (60min+) take several minutes to transcribe on CPU — use `tiny` model for speed.
- **YouTube ToS**: yt-dlp is for personal use only.
- Clean up `workspace/` and `outputs/` periodically to save disk space.

---

## 📈 Extend It Yourself

- [ ] SQLite job persistence (survives restarts)
- [ ] Background music upload + mix with FFmpeg
- [ ] Text overlay / title cards (FFmpeg drawtext)
- [ ] Auto-reframe for 9:16 (OpenCV face detection — free)
- [ ] Caption style editor (font, color, position, animation style)
- [ ] Batch download all clips as ZIP

---

Built with: Ollama + Llama3.2 + Whisper + yt-dlp + FFmpeg + FastAPI + React
