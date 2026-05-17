import asyncio
import subprocess
from pathlib import Path


def _run(cmd: list) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, capture_output=True, text=True)


async def cut_clip(video_path: str, start: float, end: float, output_path: str) -> str:
    duration = end - start
    cmd = [
        "ffmpeg", "-y",
        "-ss", str(start), "-i", video_path,
        "-t", str(duration),
        "-c:v", "libx264", "-preset", "fast", "-crf", "23",
        "-c:a", "aac", "-b:a", "128k",
        "-movflags", "+faststart",
        output_path,
    ]
    loop = asyncio.get_event_loop()
    result = await loop.run_in_executor(None, lambda: _run(cmd))
    if result.returncode != 0:
        raise RuntimeError(f"FFmpeg clip cut failed: {result.stderr[-500:]}")
    return output_path


async def burn_captions(video_path: str, srt_path: str, output_path: str) -> str:
    # On Windows, backslashes in paths need special escaping for FFmpeg filters
    escaped_srt = srt_path.replace("\\", "/").replace(":", "\\:")
    cmd = [
        "ffmpeg", "-y", "-i", video_path,
        "-vf", (
            f"subtitles='{escaped_srt}':force_style='"
            "FontName=Arial,FontSize=18,Bold=1,"
            "PrimaryColour=&H00FFFFFF,"
            "OutlineColour=&H00000000,"
            "BackColour=&H80000000,"
            "Outline=2,Shadow=1,MarginV=40,Alignment=2'"
        ),
        "-c:v", "libx264", "-preset", "fast", "-crf", "23",
        "-c:a", "copy", "-movflags", "+faststart",
        output_path,
    ]
    loop = asyncio.get_event_loop()
    result = await loop.run_in_executor(None, lambda: _run(cmd))
    if result.returncode != 0:
        print(f"Caption burn warning (non-fatal): {result.stderr[-200:]}")
        return video_path
    return output_path


async def apply_edits(video_path: str, output_path: str, edits: dict, srt_path: str = None) -> str:
    trim_start = edits.get("trim_start", 0)
    trim_end = edits.get("trim_end", None)
    speed = edits.get("speed", 1.0)
    brightness = edits.get("brightness", 0)
    contrast = edits.get("contrast", 1.0)
    saturation = edits.get("saturation", 1.0)
    vignette = edits.get("vignette", False)
    mute = edits.get("mute", False)
    volume = edits.get("volume", 1.0)
    aspect_ratio = edits.get("aspect_ratio", None)
    flip_h = edits.get("flip_horizontal", False)
    crop_zoom = edits.get("crop_zoom", 1.0)
    burn_caps = edits.get("burn_captions", False)

    input_args = ["-y"]
    if trim_start > 0:
        input_args += ["-ss", str(trim_start)]
    input_args += ["-i", video_path]
    if trim_end:
        input_args += ["-t", str(trim_end - trim_start)]

    vf_parts = []

    if crop_zoom and crop_zoom != 1.0:
        vf_parts.append(f"zoompan=z={crop_zoom}:d=1")

    if aspect_ratio:
        ratio_map = {
            "9:16": ("ih*9/16", "ih", "1080:1920"),
            "16:9": ("iw", "iw*9/16", "1920:1080"),
            "1:1": ("min(iw\\,ih)", "min(iw\\,ih)", "1080:1080"),
            "4:5": ("ih*4/5", "ih", "1080:1350"),
        }
        if aspect_ratio in ratio_map:
            w, h, scale = ratio_map[aspect_ratio]
            vf_parts.append(f"crop={w}:{h}")
            vf_parts.append(f"scale={scale}")

    if flip_h:
        vf_parts.append("hflip")

    eq_parts = []
    if brightness != 0:
        eq_parts.append(f"brightness={brightness}")
    if contrast != 1.0:
        eq_parts.append(f"contrast={contrast}")
    if saturation != 1.0:
        eq_parts.append(f"saturation={saturation}")
    if eq_parts:
        vf_parts.append(f"eq={':'.join(eq_parts)}")

    if vignette:
        vf_parts.append("vignette=PI/4")

    if burn_caps and srt_path:
        escaped_srt = srt_path.replace("\\", "/").replace(":", "\\:")
        vf_parts.append(
            f"subtitles='{escaped_srt}':force_style='"
            "FontName=Arial,FontSize=18,Bold=1,"
            "PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,"
            "BackColour=&H80000000,Outline=2,Shadow=1,MarginV=40,Alignment=2'"
        )

    af_parts = []
    if speed != 1.0:
        vf_parts.append(f"setpts={1/speed}*PTS")
        if 0.5 <= speed <= 2.0:
            af_parts.append(f"atempo={speed}")
        elif speed > 2.0:
            af_parts += ["atempo=2.0", f"atempo={speed/2.0}"]
        else:
            af_parts += ["atempo=0.5", f"atempo={speed/0.5}"]

    if mute:
        af_parts.append("volume=0")
    elif volume != 1.0:
        af_parts.append(f"volume={volume}")

    cmd = ["ffmpeg"] + input_args
    if vf_parts:
        cmd += ["-vf", ",".join(vf_parts)]
    if af_parts:
        cmd += ["-af", ",".join(af_parts)]
    cmd += [
        "-c:v", "libx264", "-preset", "fast", "-crf", "22",
        "-c:a", "aac", "-b:a", "128k",
        "-movflags", "+faststart",
        output_path,
    ]

    loop = asyncio.get_event_loop()
    result = await loop.run_in_executor(None, lambda: _run(cmd))
    if result.returncode != 0:
        raise RuntimeError(f"FFmpeg edit failed: {result.stderr[-800:]}")
    return output_path
