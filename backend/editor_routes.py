"""
Editor routes — /api/editor/*
"""
import uuid
from pathlib import Path
from fastapi import APIRouter, BackgroundTasks, HTTPException
from pydantic import BaseModel
from typing import Optional

from services.clipper import apply_edits

editor_router = APIRouter(prefix="/api/editor", tags=["editor"])

OUTPUT_DIR = Path("./outputs")
edit_jobs: dict = {}


class EditRequest(BaseModel):
    job_id: str
    clip_index: int
    edits: dict
    output_name: Optional[str] = None


@editor_router.post("/apply")
async def apply_clip_edits(req: EditRequest, background_tasks: BackgroundTasks):
    from main import jobs

    if req.job_id not in jobs:
        raise HTTPException(status_code=404, detail="Job not found")

    job = jobs[req.job_id]
    clips = job.get("clips", [])
    if req.clip_index >= len(clips):
        raise HTTPException(status_code=404, detail="Clip not found")

    clip = clips[req.clip_index]
    source_path = clip.get("output_path")
    srt_path = clip.get("srt_path")

    if not source_path or not Path(source_path).exists():
        raise HTTPException(status_code=404, detail="Clip file not found")

    edit_id = str(uuid.uuid4())[:8]
    output_name = req.output_name or f"edited_{edit_id}.mp4"
    output_path = str(OUTPUT_DIR / req.job_id / output_name)

    edit_jobs[edit_id] = {
        "edit_id": edit_id,
        "status": "processing",
        "progress": 0,
        "output_url": None,
        "error": None,
    }

    background_tasks.add_task(_run_edit, edit_id, source_path, output_path, req.edits, srt_path)
    return {"edit_id": edit_id, "status": "processing"}


@editor_router.get("/status/{edit_id}")
def get_edit_status(edit_id: str):
    if edit_id not in edit_jobs:
        raise HTTPException(status_code=404, detail="Edit job not found")
    return edit_jobs[edit_id]


@editor_router.get("/presets")
def get_presets():
    return {
        "presets": [
            {"id": "vivid",     "name": "Vivid",     "icon": "🌈", "edits": {"brightness": 0.05, "contrast": 1.2, "saturation": 1.4}},
            {"id": "cinematic", "name": "Cinema",    "icon": "🎬", "edits": {"brightness": -0.05, "contrast": 1.3, "saturation": 0.85, "vignette": True}},
            {"id": "warm",      "name": "Warm",      "icon": "🌅", "edits": {"brightness": 0.08, "contrast": 1.1, "saturation": 1.2}},
            {"id": "cold",      "name": "Cold",      "icon": "❄️", "edits": {"brightness": -0.02, "contrast": 1.15, "saturation": 0.7}},
            {"id": "bw",        "name": "B&W",       "icon": "⬛", "edits": {"saturation": 0, "contrast": 1.3}},
            {"id": "fade",      "name": "Fade",      "icon": "🌫️", "edits": {"brightness": 0.1, "contrast": 0.85, "saturation": 0.8}},
            {"id": "drama",     "name": "Drama",     "icon": "🎭", "edits": {"brightness": -0.1, "contrast": 1.5, "saturation": 1.1, "vignette": True}},
            {"id": "retro",     "name": "Retro",     "icon": "📼", "edits": {"brightness": 0.05, "contrast": 0.9, "saturation": 0.75}},
        ]
    }


async def _run_edit(edit_id: str, source: str, output: str, edits: dict, srt_path: str):
    try:
        edit_jobs[edit_id]["progress"] = 20
        await apply_edits(video_path=source, output_path=output, edits=edits, srt_path=srt_path)
        output_url = "/outputs/" + "/".join(Path(output).parts[-2:])
        edit_jobs[edit_id].update({"status": "done", "progress": 100, "output_url": output_url})
    except Exception as e:
        edit_jobs[edit_id].update({"status": "error", "error": str(e)})
