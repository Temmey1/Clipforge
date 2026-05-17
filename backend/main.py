import sys
if sys.platform == "win32":
    import asyncio
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

import os
import uuid
import json
import subprocess
import shutil
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, UploadFile, File, Form, BackgroundTasks, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
import uvicorn

from services.downloader import download_youtube_video
from services.transcriber import transcribe_video
from services.clipper import cut_clip, burn_captions
from services.analyzer import analyze_transcript
from editor_routes import editor_router

app = FastAPI(title="ClipForge API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

WORK_DIR = Path("./workspace")
WORK_DIR.mkdir(exist_ok=True)
OUTPUT_DIR = Path("./outputs")
OUTPUT_DIR.mkdir(exist_ok=True)

app.mount("/outputs", StaticFiles(directory="outputs"), name="outputs")
app.include_router(editor_router)

jobs: dict = {}


def update_job(job_id: str, **kwargs):
    if job_id in jobs:
        jobs[job_id].update(kwargs)


@app.get("/")
def root():
    return {"status": "ClipForge API running", "version": "1.0.0"}


@app.get("/health")
def health():
    # Also check Ollama
    try:
        import httpx
        r = httpx.get("http://localhost:11434/api/tags", timeout=3)
        ollama_ok = r.status_code == 200
        models = [m["name"] for m in r.json().get("models", [])]
    except Exception:
        ollama_ok = False
        models = []
    return {"status": "ok", "ollama": ollama_ok, "models": models}


@app.post("/api/upload")
async def upload_video(file: UploadFile = File(...)):
    job_id = str(uuid.uuid4())
    job_dir = WORK_DIR / job_id
    job_dir.mkdir(parents=True, exist_ok=True)

    ext = Path(file.filename).suffix or ".mp4"
    video_path = job_dir / f"source{ext}"

    with open(video_path, "wb") as f:
        content = await file.read()
        f.write(content)

    duration = get_video_duration(str(video_path))
    jobs[job_id] = {
        "id": job_id,
        "status": "uploaded",
        "source": "upload",
        "filename": file.filename,
        "video_path": str(video_path),
        "duration": duration,
        "progress": 0,
        "clips": [],
        "transcript": None,
        "error": None,
    }
    return {"job_id": job_id, "duration": duration, "filename": file.filename}



@app.post("/api/process/new")
async def process_new_youtube(
    background_tasks: BackgroundTasks,
    youtube_url: str = Form(...),
    num_clips: int = Form(5),
    min_duration: int = Form(30),
    max_duration: int = Form(90),
    caption_style: str = Form("both"),
    whisper_model: str = Form("base"),
):
    """Create a new job for a YouTube URL and start processing immediately."""
    job_id = str(uuid.uuid4())
    job_dir = WORK_DIR / job_id
    job_dir.mkdir(parents=True, exist_ok=True)

    jobs[job_id] = {
        "id": job_id,
        "status": "downloading",
        "source": "youtube",
        "url": youtube_url,
        "video_path": None,
        "duration": None,
        "progress": 5,
        "clips": [],
        "transcript": None,
        "error": None,
        "num_clips": num_clips,
        "min_duration": min_duration,
        "max_duration": max_duration,
        "caption_style": caption_style,
        "whisper_model": whisper_model,
    }

    background_tasks.add_task(run_pipeline, job_id)
    return {"job_id": job_id, "status": "downloading"}


@app.post("/api/process/{job_id}")
async def process_video(
    job_id: str,
    background_tasks: BackgroundTasks,
    num_clips: int = Form(5),
    min_duration: int = Form(30),
    max_duration: int = Form(90),
    caption_style: str = Form("both"),
    whisper_model: str = Form("base"),
    youtube_url: Optional[str] = Form(None),
):
    if youtube_url:
        job_dir = WORK_DIR / job_id
        job_dir.mkdir(parents=True, exist_ok=True)
        jobs[job_id] = {
            "id": job_id,
            "status": "downloading",
            "source": "youtube",
            "url": youtube_url,
            "video_path": None,
            "duration": None,
            "progress": 5,
            "clips": [],
            "transcript": None,
            "error": None,
        }
    elif job_id not in jobs:
        raise HTTPException(status_code=404, detail="Job not found")

    jobs[job_id].update({
        "num_clips": num_clips,
        "min_duration": min_duration,
        "max_duration": max_duration,
        "caption_style": caption_style,
        "whisper_model": whisper_model,
    })

    background_tasks.add_task(run_pipeline, job_id)
    return {"job_id": job_id, "status": "processing"}


@app.get("/api/job/{job_id}")
def get_job(job_id: str):
    if job_id not in jobs:
        raise HTTPException(status_code=404, detail="Job not found")
    return jobs[job_id]


@app.get("/api/jobs")
def list_jobs():
    return list(jobs.values())


@app.delete("/api/job/{job_id}")
def delete_job(job_id: str):
    if job_id not in jobs:
        raise HTTPException(status_code=404, detail="Job not found")
    job_dir = WORK_DIR / job_id
    if job_dir.exists():
        shutil.rmtree(job_dir)
    del jobs[job_id]
    return {"deleted": job_id}


@app.get("/api/download/{job_id}/{clip_index}")
def download_clip(job_id: str, clip_index: int):
    if job_id not in jobs:
        raise HTTPException(status_code=404, detail="Job not found")
    clips = jobs[job_id].get("clips", [])
    if clip_index >= len(clips):
        raise HTTPException(status_code=404, detail="Clip not found")
    path = clips[clip_index].get("output_path")
    if not path or not Path(path).exists():
        raise HTTPException(status_code=404, detail="Clip file not found")
    return FileResponse(path, media_type="video/mp4", filename=f"clip_{clip_index+1}.mp4")


def get_video_duration(video_path: str) -> float:
    try:
        result = subprocess.run(
            ["ffprobe", "-v", "quiet", "-print_format", "json", "-show_format", video_path],
            capture_output=True, text=True,
        )
        info = json.loads(result.stdout)
        return float(info["format"]["duration"])
    except Exception:
        return 0.0


async def run_pipeline(job_id: str):
    job = jobs[job_id]
    job_dir = WORK_DIR / job_id
    job_dir.mkdir(parents=True, exist_ok=True)

    try:
        if job["source"] == "youtube":
            update_job(job_id, status="downloading", progress=10)
            video_path = await download_youtube_video(job["url"], str(job_dir))
            duration = get_video_duration(video_path)
            update_job(job_id, video_path=video_path, duration=duration, progress=25)

        video_path = jobs[job_id]["video_path"]

        update_job(job_id, status="transcribing", progress=30)
        transcript = await transcribe_video(video_path, model_size=job.get("whisper_model", "base"))
        update_job(job_id, transcript=transcript, progress=55)

        update_job(job_id, status="analyzing", progress=60)
        moments = await analyze_transcript(
            transcript=transcript,
            num_clips=job.get("num_clips", 5),
            min_duration=job.get("min_duration", 30),
            max_duration=job.get("max_duration", 90),
        )
        update_job(job_id, moments=moments, progress=70)

        update_job(job_id, status="cutting", progress=75)
        output_dir = OUTPUT_DIR / job_id
        output_dir.mkdir(parents=True, exist_ok=True)

        clips = []
        for i, moment in enumerate(moments):
            update_job(job_id, progress=75 + int((i / max(len(moments), 1)) * 20))

            clip_path = str(output_dir / f"clip_{i+1}.mp4")
            srt_path = str(output_dir / f"clip_{i+1}.srt")

            await cut_clip(video_path=video_path, start=moment["start"], end=moment["end"], output_path=clip_path)

            clip_segs = [
                s for s in transcript.get("segments", [])
                if s["start"] >= moment["start"] - 0.5 and s["end"] <= moment["end"] + 1
            ]
            write_srt(clip_segs, moment["start"], srt_path)

            final_path = clip_path
            if job.get("caption_style") in ("burned", "both"):
                burned_path = str(output_dir / f"clip_{i+1}_captioned.mp4")
                await burn_captions(clip_path, srt_path, burned_path)
                if Path(burned_path).exists():
                    final_path = burned_path

            clips.append({
                "index": i,
                "title": moment.get("title", f"Clip {i+1}"),
                "hook": moment.get("hook", ""),
                "reason": moment.get("reason", ""),
                "score": moment.get("score", 0),
                "start": moment["start"],
                "end": moment["end"],
                "duration": moment["end"] - moment["start"],
                "output_path": final_path,
                "raw_path": clip_path,
                "srt_path": srt_path if Path(srt_path).exists() else None,
                "url": f"/outputs/{job_id}/{Path(final_path).name}",
                "srt_url": f"/outputs/{job_id}/clip_{i+1}.srt" if Path(srt_path).exists() else None,
            })

        update_job(job_id, status="done", progress=100, clips=clips)

    except Exception as e:
        import traceback
        update_job(job_id, status="error", error=str(e), traceback=traceback.format_exc())


def write_srt(segments: list, offset: float, srt_path: str):
    def fmt(s: float) -> str:
        h, m = int(s // 3600), int((s % 3600) // 60)
        sec, ms = int(s % 60), int((s - int(s)) * 1000)
        return f"{h:02d}:{m:02d}:{sec:02d},{ms:03d}"

    lines = []
    for i, seg in enumerate(segments, 1):
        lines += [
            str(i),
            f"{fmt(max(0, seg['start'] - offset))} --> {fmt(max(0, seg['end'] - offset))}",
            seg["text"].strip(),
            ""
        ]
    with open(srt_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))


if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
