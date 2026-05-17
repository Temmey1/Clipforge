#!/bin/bash
set -e

echo ""
echo "🔥 ClipForge Backend — 100% Free Setup"
echo "======================================="
echo ""

# ── 1. Python ──────────────────────────────────────────────────────────────
python3 --version &>/dev/null || { echo "❌ Python 3 not found. Install from https://python.org"; exit 1; }
echo "✅ Python found"

# ── 2. FFmpeg ──────────────────────────────────────────────────────────────
ffmpeg -version &>/dev/null || {
  echo "❌ FFmpeg not found."
  echo "   Ubuntu/Debian : sudo apt install ffmpeg"
  echo "   macOS         : brew install ffmpeg"
  echo "   Windows       : https://ffmpeg.org/download.html (add to PATH)"
  exit 1
}
echo "✅ FFmpeg found"

# ── 3. yt-dlp ─────────────────────────────────────────────────────────────
yt-dlp --version &>/dev/null || {
  echo "⚠️  yt-dlp not found — installing..."
  pip3 install yt-dlp
}
echo "✅ yt-dlp found"

# ── 4. Ollama ──────────────────────────────────────────────────────────────
if ! command -v ollama &>/dev/null; then
  echo ""
  echo "⚙️  Ollama not found — installing now..."
  echo "   (This is the free local LLM runtime — replaces Claude/OpenAI)"
  echo ""

  OS="$(uname -s)"
  if [ "$OS" = "Linux" ]; then
    curl -fsSL https://ollama.com/install.sh | sh
  elif [ "$OS" = "Darwin" ]; then
    brew install ollama || curl -fsSL https://ollama.com/install.sh | sh
  else
    echo "❌ Windows detected."
    echo "   Download Ollama from: https://ollama.com/download"
    echo "   After installing, run: ollama pull llama3.2"
    echo "   Then re-run this script."
    exit 1
  fi
fi
echo "✅ Ollama found"

# ── 5. Start Ollama server (background) ───────────────────────────────────
if ! curl -s http://localhost:11434/api/tags &>/dev/null; then
  echo "🚀 Starting Ollama server in background..."
  ollama serve &>/dev/null &
  sleep 3
fi
echo "✅ Ollama server running"

# ── 6. Pull model if not present ──────────────────────────────────────────
MODEL="llama3.2"
if ! ollama list 2>/dev/null | grep -q "$MODEL"; then
  echo ""
  echo "📥 Downloading $MODEL (first time only — ~2GB)..."
  echo "   This uses your GPU for fast inference."
  echo ""
  ollama pull "$MODEL"
fi
echo "✅ Model $MODEL ready"

# ── 7. Python packages ────────────────────────────────────────────────────
echo ""
echo "📦 Installing Python packages..."
pip3 install -r requirements.txt -q

# ── 8. Workspace dirs ─────────────────────────────────────────────────────
mkdir -p workspace outputs

echo ""
echo "════════════════════════════════════════"
echo "✅ All systems go!"
echo "🌐 Backend: http://localhost:8000"
echo "🤖 Ollama:  http://localhost:11434"
echo "════════════════════════════════════════"
echo ""

python3 -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload
