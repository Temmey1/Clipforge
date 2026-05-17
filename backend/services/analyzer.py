import json
import re
import httpx
from typing import Optional

OLLAMA_URL = "http://localhost:11434/api/generate"
OLLAMA_MODEL = "llama3.2"


async def analyze_transcript(
    transcript: dict,
    num_clips: int = 5,
    min_duration: int = 30,
    max_duration: int = 90,
    context: Optional[str] = None,
) -> list:
    segments = transcript.get("segments", [])
    if not segments:
        raise RuntimeError("No transcript segments found.")

    total_duration = segments[-1]["end"]

    # Keep prompt SHORT — only every 3rd segment, max 2000 chars
    sampled = segments[::3]
    segment_lines = []
    for seg in sampled:
        segment_lines.append(f"[{seg['start']:.0f}s]: {seg['text']}")
    segment_text = "\n".join(segment_lines)
    if len(segment_text) > 2000:
        segment_text = segment_text[:2000]

    prompt = (
        f"Video transcript ({total_duration:.0f}s total):\n"
        f"{segment_text}\n\n"
        f"Find {num_clips} best clips ({min_duration}-{max_duration}s each). "
        f"Reply ONLY with JSON, no explanation:\n"
        f'{{"clips":[{{"title":"..","hook":"..","start":0.0,"end":45.0,"score":80}}]}}'
    )

    try:
        # Use streaming so we collect tokens as they arrive — never times out mid-generation
        raw = await _stream_ollama(prompt)
        clips = extract_clips(raw, total_duration, min_duration, max_duration)
        if clips:
            return clips[:num_clips]
        # If extraction failed, try once more with a simpler prompt
        raw2 = await _stream_ollama(_simple_prompt(total_duration, num_clips, min_duration, max_duration, segment_text))
        clips = extract_clips(raw2, total_duration, min_duration, max_duration)
        if clips:
            return clips[:num_clips]
    except httpx.ConnectError:
        raise RuntimeError("Cannot connect to Ollama. Run: ollama serve")
    except Exception as e:
        print(f"Ollama failed: {e} — using fallback clips")

    # Always fall back to evenly-spaced clips rather than crashing
    return generate_fallback_clips(segments, num_clips, min_duration, max_duration, total_duration)


async def _stream_ollama(prompt: str) -> str:
    """Stream tokens from Ollama with no hard timeout on generation."""
    collected = []
    async with httpx.AsyncClient(timeout=httpx.Timeout(30.0, read=600.0)) as client:
        async with client.stream(
            "POST",
            OLLAMA_URL,
            json={
                "model": OLLAMA_MODEL,
                "prompt": prompt,
                "stream": True,
                "options": {"temperature": 0.1, "num_predict": 512},
            },
        ) as response:
            if response.status_code != 200:
                raise RuntimeError(f"Ollama HTTP {response.status_code}")
            async for line in response.aiter_lines():
                if not line.strip():
                    continue
                try:
                    chunk = json.loads(line)
                    collected.append(chunk.get("response", ""))
                    if chunk.get("done"):
                        break
                except json.JSONDecodeError:
                    continue
    return "".join(collected)


def _simple_prompt(total_duration, num_clips, min_dur, max_dur, segment_text):
    # Even simpler fallback prompt
    step = total_duration / num_clips
    examples = []
    for i in range(num_clips):
        s = round(step * i, 0)
        e = round(min(s + min_dur, total_duration), 0)
        examples.append(f'{{"title":"Clip {i+1}","hook":"key moment","start":{s},"end":{e},"score":{80-i*5}}}')
    example_json = '{"clips":[' + ",".join(examples) + "]}"
    return (
        f"Transcript sample:\n{segment_text[:800]}\n\n"
        f"Pick {num_clips} engaging moments ({min_dur}-{max_dur}s). "
        f"Respond ONLY with JSON like: {example_json}"
    )


def extract_clips(raw: str, total_duration: float, min_dur: int, max_dur: int) -> list:
    """Robustly extract clips from any LLM response format."""
    if not raw:
        return []

    # Strip markdown fences
    raw = re.sub(r"```(?:json)?", "", raw).strip()

    # Find JSON object
    start_idx = raw.find("{")
    end_idx = raw.rfind("}") + 1
    if start_idx == -1:
        # Try array
        start_idx = raw.find("[")
        end_idx = raw.rfind("]") + 1
        if start_idx == -1:
            return []
        raw = '{"clips":' + raw[start_idx:end_idx] + "}"
    else:
        raw = raw[start_idx:end_idx]

    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError:
        # Try to fix common LLM JSON mistakes
        raw = re.sub(r",\s*}", "}", raw)
        raw = re.sub(r",\s*]", "]", raw)
        try:
            parsed = json.loads(raw)
        except json.JSONDecodeError:
            return []

    clips_raw = parsed.get("clips", [])
    if not clips_raw:
        return []

    valid = []
    for clip in clips_raw:
        if not isinstance(clip, dict):
            continue
        try:
            s = float(clip.get("start", 0))
            e = float(clip.get("end", s + min_dur))
            dur = e - s
            if dur < min_dur: e = s + min_dur
            if dur > max_dur: e = s + max_dur
            s = max(0.0, s)
            e = min(total_duration, e)
            if e - s < 5:
                continue
            valid.append({
                "title": str(clip.get("title", "Clip"))[:60],
                "hook": str(clip.get("hook", ""))[:120],
                "reason": str(clip.get("reason", clip.get("hook", "")))[:120],
                "score": min(100, max(0, int(float(clip.get("score", 70))))),
                "start": round(s, 1),
                "end": round(e, 1),
            })
        except (ValueError, TypeError):
            continue

    valid.sort(key=lambda x: x["score"], reverse=True)
    return valid


def generate_fallback_clips(segments, num_clips, min_dur, max_dur, total_duration):
    """Evenly-spaced clips when LLM fails — always produces results."""
    clips = []
    step = total_duration / (num_clips + 1)
    for i in range(num_clips):
        start = round(step * (i + 0.5), 1)
        end = round(min(start + min_dur, total_duration), 1)
        start = round(max(0, end - min_dur), 1)
        # Snap start to nearest segment
        nearest = min(segments, key=lambda s: abs(s["start"] - start))
        start = round(nearest["start"], 1)
        end = round(min(start + min_dur, total_duration), 1)
        clips.append({
            "title": f"Highlight {i + 1}",
            "hook": "Key moment from video",
            "reason": "Auto-generated (AI analysis unavailable)",
            "score": max(10, 50 - i * 5),
            "start": start,
            "end": end,
        })
    return clips
