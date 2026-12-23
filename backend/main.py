import json
import os
from pathlib import Path
from typing import List, Literal, Optional
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from google import genai
from google.genai import types

app = FastAPI(title="Telugu Episode Script Studio")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "https://storiesstudioai.netlify.app",
    ],
    allow_methods=["*"],
    allow_headers=["*"],
)

HISTORY_FILE = Path(__file__).resolve().parent / "episodes_history.json"
MAX_CHAR_LIMIT = 890
NARRATION_VOICE = "Female Native VO"


def character_count(text: str) -> int:
    return len(text.encode("utf-16-le")) // 2

SERIES_CONFIG = {
    "90s": {
        "label": "Village Childhood Nostalgia",
        "character_and_location_lock": (
            "9:16 vertical, warm cinematic South Indian village childhood illustration, golden hour light, "
            "red-tiled village houses, neem trees, dusty lane. Keep exact same child faces, hairstyles, "
            "cotton half-shirts and shorts, and courtyard background from the reference image."
        ),
        "story_rules": (
            "Write an emotional, humorous, relatable South Indian village childhood story in spoken Telugu. "
            "Do NOT use the words '90s', '1990s', or 'nineties' anywhere in the title, narration, or dialogue. "
            "Focus on pure childhood emotion, friendship, and everyday village moments."
        ),
    },
    "kids": {
        "label": "Chintu, Bunty & Bujji (3D Comedy)",
        "character_and_location_lock": (
            "9:16 vertical, 3D Pixar-style animation, sunny South Indian village courtyard with red-tiled house and neem tree. "
            "Chintu (8yo boy, spiky black hair, yellow half-sleeve shirt, blue shorts), "
            "Bunty (7yo boy, round face, red t-shirt, brown shorts), "
            "Bujji (small brown Indian pariah puppy with floppy ears). "
            "Keep exact same faces, outfits, and courtyard from the reference image."
        ),
        "story_rules": (
            "Write a relatable everyday village comedy in authentic Godavari Telugu slang with playful sarcasm "
            "between Chintu, Bunty, and their puppy Bujji."
        ),
    },
    "puranas": {
        "label": "Mana Purana Lokam",
        "character_and_location_lock": (
            "9:16 vertical, epic Indian mythological 3D painterly illustration, divine golden lighting, "
            "traditional silk dhotis, ornate temple/forest/celestial backdrop. "
            "Keep exact same deity/character faces, crowns, tilak, and attire across all frames."
        ),
        "story_rules": (
            "Write a factually accurate Hindu Purana episode in dignified, resonant spoken Telugu. "
            "Ensure scriptural accuracy of characters, boons, weapons, and events."
        ),
    },
}

# ==========================================
# DATA MODELS
# ==========================================
class GenerateRequest(BaseModel):
    series_key: Literal["90s", "kids", "puranas"]
    topic_idea: str
    setting_location: Optional[str] = ""
    duration_seconds: int = Field(default=90, ge=30, le=120)

class Scene(BaseModel):
    scene_number: int
    duration_seconds: int = 10
    telugu_scene_title: str
    visual_description: str
    animation_prompt: str
    telugu_narration_and_dialogue: str
    narration_voice: str
    audio_cues: str
    image_1_start_prompt: str
    image_2_end_prompt: str

class EpisodeScript(BaseModel):
    episode_number: int
    series_key: str
    total_duration_seconds: int
    telugu_title: str
    english_theme_summary: str
    hook_telugu: str
    scenes: List[Scene]
    youtube_shorts_title: str
    instagram_caption_and_hashtags: str

# ==========================================
# HISTORY HELPERS
# ==========================================
def load_history() -> dict:
    data = {"90s": [], "kids": [], "puranas": []}
    if not HISTORY_FILE.exists():
        HISTORY_FILE.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
        return data

    try:
        stored = json.loads(HISTORY_FILE.read_text(encoding="utf-8"))
        if isinstance(stored, dict):
            for series_key in data:
                entries = stored.get(series_key)
                if isinstance(entries, list):
                    data[series_key] = entries
    except (json.JSONDecodeError, OSError):
        HISTORY_FILE.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")

    return data

def save_to_history(series_key: str, episode: EpisodeScript):
    history = load_history()
    history.setdefault(series_key, []).append({
        "episode_number": episode.episode_number,
        "telugu_title": episode.telugu_title,
        "english_theme_summary": episode.english_theme_summary,
        "duration": f"{episode.total_duration_seconds}s",
    })
    HISTORY_FILE.write_text(json.dumps(history, indent=2, ensure_ascii=False), encoding="utf-8")

# ==========================================
# LENGTH VALIDATION (< 900 CHARS)
# ==========================================
def enforce_length(client: genai.Client, text: str, label: str) -> str:
    attempts = 0
    while character_count(text) >= 900 and attempts < 3:
        attempts += 1
        resp = client.models.generate_content(
            model="gemini-3.8-flash",
            contents=(
                f"Shorten this text strictly under {MAX_CHAR_LIMIT} characters while keeping the exact "
                f"meaning, Telugu script/slang, and character/location consistency anchors. "
                f"Return ONLY the shortened text:\n\n{text}"
            ),
        )
        text = resp.text.strip()
    length = character_count(text)
    if length >= 900:
        raise ValueError(f"{label} exceeded 900 characters ({length}) after compression.")
    return text

# ==========================================
# API ENDPOINTS
# ==========================================
@app.get("/api/history")
def get_history():
    return load_history()

@app.post("/api/generate", response_model=EpisodeScript)
def generate_episode(req: GenerateRequest):
    if not os.getenv("GEMINI_API_KEY"):
        raise HTTPException(
            status_code=503,
            detail="GEMINI_API_KEY is not configured on the backend.",
        )

    client = genai.Client()  # Uses GEMINI_API_KEY env variable
    cfg = SERIES_CONFIG[req.series_key]

    # Calculate exact number of 10-second scenes (90s -> 9 scenes, 120s -> 12 scenes)
    num_scenes = max(1, round(req.duration_seconds / 10))
    actual_duration = num_scenes * 10

    history = load_history()
    entries = history.get(req.series_key, [])
    next_ep = (entries[-1]["episode_number"] + 1) if entries else 1
    past_str = "\n".join(
        f"Ep {e['episode_number']}: {e['telugu_title']} ({e['english_theme_summary']})"
        for e in entries[-50:]
    ) or "None yet."

    location_clause = (
        f"Specific Setting / Where it happens: {req.setting_location}"
        if (req.setting_location or "").strip()
        else "Use the default signature village/series setting."
    )

    system_prompt = f"""
You are an expert Telugu short-form video showrunner.
SERIES RULES: {cfg['story_rules']}
CHARACTER & LOCATION LOCK: {cfg['character_and_location_lock']}

HARD CONSTRAINTS:
1. Generate Episode #{next_ep} with EXACTLY {num_scenes} scenes (each scene = 10 seconds, total = {actual_duration} seconds).
2. Build a complete story arc (Hook -> Rising Action -> Comedy/Emotional Peak -> Satisfying Ending) paced across all {num_scenes} scenes.
3. Keep the entire story wholesome, family-friendly, and age-appropriate. Depict children only in ordinary, safe daily activities with suitable clothing. Do not sexualize or adultify child characters; avoid suggestive framing, body-focused descriptions, intimate contact, violence, injury, distress, or dangerous situations.
4. Describe actions plainly and neutrally. Keep children away from roads, open flames, heights, deep water, and dangerous tools; use safe alternatives if a story idea suggests a risky activity.
5. Use ONE consistent narrator for the entire episode, including the hook and every scene: a natural female Telugu voice. narration_voice MUST be exactly "{NARRATION_VOICE}" in every scene. Write all spoken content as this single narrator's Telugu narration; do not switch to character voices, alternate speakers, or add dialogue delivery/voice labels.
6. Provide EXACTLY TWO image prompts per scene: image_1_start_prompt (the accurate opening moment) and image_2_end_prompt (the accurate final moment). Do not provide a middle image.
7. visual_description, animation_prompt, narration, audio_cues, and both image prompts must depict the same safe, ordinary scene action and named characters. The start image must show the action before it happens; the end image must show the described result. Do not invent characters, props, actions, or locations that are not established by the story.
8. Both image prompts and animation_prompt must keep exact character faces, outfits, and background architecture from CHARACTER & LOCATION LOCK; animation_prompt must describe a smooth, plausible transition from the start image to the end image within 10 seconds.
9. Every scene text field (telugu_scene_title, visual_description, animation_prompt, telugu_narration_and_dialogue, narration_voice, audio_cues, image_1_start_prompt, image_2_end_prompt) MUST be strictly LESS THAN 900 characters.
10. Do NOT repeat any of these previously created episodes:
{past_str}
"""

    user_prompt = (
        f"Topic / Story Idea: {req.topic_idea}\n"
        f"{location_clause}\n"
        f"Target Duration: {actual_duration} seconds ({num_scenes} scenes of 10s each)."
    )

    try:
        response = client.models.generate_content(
            model="gemini-3.8-flash",
            contents=user_prompt,
            config=types.GenerateContentConfig(
                system_instruction=system_prompt,
                response_mime_type="application/json",
                response_schema=EpisodeScript,
                temperature=0.7,
            ),
        )
        episode = EpisodeScript.model_validate_json(response.text)
        episode.episode_number = next_ep
        episode.series_key = req.series_key
        episode.total_duration_seconds = actual_duration

        for s in episode.scenes:
            s.duration_seconds = 10
            s.narration_voice = NARRATION_VOICE
            for field_name in (
                "telugu_scene_title",
                "visual_description",
                "animation_prompt",
                "telugu_narration_and_dialogue",
                "narration_voice",
                "audio_cues",
                "image_1_start_prompt",
                "image_2_end_prompt",
            ):
                value = getattr(s, field_name)
                setattr(
                    s,
                    field_name,
                    enforce_length(client, value, f"Scene {s.scene_number} {field_name}"),
                )

        save_to_history(req.series_key, episode)
        return episode

    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))