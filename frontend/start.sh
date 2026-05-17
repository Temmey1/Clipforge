#!/bin/bash
set -e

echo "⚡ ClipForge Frontend"
echo "===================="

# Check Node
node --version || { echo "❌ Node.js required (v18+)"; exit 1; }

# Install deps
echo "📦 Installing packages..."
npm install

echo ""
echo "✅ Starting dev server on http://localhost:5173"
echo ""
npm run dev
