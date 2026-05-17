import asyncio
import subprocess
import sys
from pathlib import Path


async def download_youtube_video(url: str, output_dir: str) -> str:
    """Download a YouTube video using yt-dlp and return the file path.
    Uses run_in_executor to avoid Windows asyncio subprocess limitations."""
    output_template = str(Path(output_dir) / "source.%(ext)s")

    cmd = [
        sys.executable, "-m", "yt_dlp",
        "--format", "bestvideo[ext=mp4][height<=1080]+bestaudio[ext=m4a]/best[ext=mp4]/best",
        "--merge-output-format", "mp4",
        "--output", output_template,
        "--no-playlist",
        "--no-warnings",
        url,
    ]

    loop = asyncio.get_event_loop()
    result = await loop.run_in_executor(
        None,
        lambda: subprocess.run(cmd, capture_output=True, text=True)
    )

    if result.returncode != 0:
        raise RuntimeError(f"yt-dlp failed: {result.stderr[:500]}")

    output_path = Path(output_dir)
    for ext in ["mp4", "mkv", "webm", "mov"]:
        candidate = output_path / f"source.{ext}"
        if candidate.exists():
            return str(candidate)

    for f in output_path.iterdir():
        if f.suffix.lower() in [".mp4", ".mkv", ".webm", ".mov"]:
            return str(f)

    raise RuntimeError("Downloaded file not found after yt-dlp completed")
