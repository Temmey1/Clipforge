import asyncio
import json
import subprocess
import sys
from pathlib import Path


async def transcribe_video(video_path: str, model_size: str = "base") -> dict:
    """Transcribe a video using OpenAI Whisper locally."""
    audio_path = str(Path(video_path).with_suffix(".wav"))

    loop = asyncio.get_event_loop()

    # Extract audio with FFmpeg
    extract_cmd = [
        "ffmpeg", "-y", "-i", video_path,
        "-ar", "16000", "-ac", "1", "-f", "wav", audio_path,
    ]
    result = await loop.run_in_executor(
        None,
        lambda: subprocess.run(extract_cmd, capture_output=True, text=True)
    )
    if result.returncode != 0:
        raise RuntimeError(f"Audio extraction failed: {result.stderr[:300]}")

    # Run Whisper — redirect ALL stderr so only JSON hits stdout
    whisper_script = f"""
import whisper, json, sys, os
# Suppress all prints to stderr
import warnings
warnings.filterwarnings("ignore")

model = whisper.load_model("{model_size}")
result = model.transcribe(r"{audio_path}", word_timestamps=True, verbose=False)

segments = []
for seg in result.get("segments", []):
    segments.append({{
        "id": seg.get("id", 0),
        "start": float(seg.get("start", 0)),
        "end": float(seg.get("end", 0)),
        "text": seg.get("text", "").strip(),
        "words": seg.get("words", []),
    }})

output = {{
    "text": result.get("text", ""),
    "language": result.get("language", "en"),
    "segments": segments,
}}

# Print ONLY the JSON, nothing else
sys.stdout.write(json.dumps(output))
sys.stdout.flush()
"""

    result2 = await loop.run_in_executor(
        None,
        lambda: subprocess.run(
            [sys.executable, "-c", whisper_script],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
    )

    if result2.returncode != 0:
        raise RuntimeError(f"Whisper transcription failed: {result2.stderr[:500]}")

    raw = result2.stdout.strip()

    # Find the JSON object — skip any stray text before it
    start_idx = raw.find("{")
    if start_idx == -1:
        raise RuntimeError(f"No JSON found in Whisper output. Got: {raw[:300]}")

    raw = raw[start_idx:]

    try:
        data = json.loads(raw)
    except json.JSONDecodeError as e:
        raise RuntimeError(f"Failed to parse Whisper JSON: {e}\nRaw output: {raw[:400]}")

    return {
        "text": data.get("text", ""),
        "language": data.get("language", "en"),
        "segments": data.get("segments", []),
    }
