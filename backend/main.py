from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from youtube_transcript_api import YouTubeTranscriptApi
import re
import anthropic
import db

app = FastAPI()
claude = anthropic.Anthropic()
db.init_db()  # creates backend/florecer.db and the words table if missing

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
# Pydantic model for request body
class TranscriptRequest(BaseModel):
    url: str

# Pydantic model for translation request
class TranslationRequest(BaseModel):
    line: str
    target_word: str

# Pydantic model for line translation request
class LineTranslationRequest(BaseModel):
    line: str

# Shape Claude must return for a line translation
class LineTranslation(BaseModel):
    translation: str
    explanation: str

# Pydantic model for saving a clicked word
class SavedWordRequest(BaseModel):
    word: str
    translation: str
    definition: str
    line: str
    video_id: str

# Pydantic model for recording a watched video
class SavedVideoRequest(BaseModel):
    video_id: str
    title: str = ""

# Shape Claude must return for a word definition
class WordDefinition(BaseModel):
    translation: str
    definition: str

def get_video_id(url: str):
    match = re.search(r"(?:v=|youtu\.be/|embed/|shorts/)([\w-]{11})", url)
    if not match:
        raise HTTPException(status_code=400, detail="Invalid YouTube URL")
    return match.group(1)

def fetch_transcript(video_id: str):
    try:
        ytt_api = YouTubeTranscriptApi()
        transcript = ytt_api.fetch(video_id, languages=["es", "es-419"])

        return [
            {
                "text": item.text,
                "start": item.start,
                "duration": item.duration,
            }
            for item in transcript
        ]

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))



def translate_word(line: str, target_word: str) -> str:
    prompt = (
        f'Translate the Spanish word "{target_word}" into English, '
        f'as it is used in this line: "{line}"\n\n'
        "Respond with only the English translation, one word, or up to 3 words "
        "if necessary. Do not include any other text or explanation."
    )
    try:
        response = claude.messages.create(
            model="claude-haiku-5-5",
            max_tokens=1024,
            output_config={"effort": "low"},
            messages=[{"role": "user", "content": prompt}],
        )
    except anthropic.RateLimitError:
        raise HTTPException(status_code=429, detail="Too many translation requests. Try again shortly.")
    except anthropic.APIStatusError as e:
        raise HTTPException(status_code=502, detail=f"Translation failed: {e.message}")
    except anthropic.APIConnectionError:
        raise HTTPException(status_code=502, detail="Couldn't reach the translation service.")

    if response.stop_reason == "refusal":
        raise HTTPException(status_code=422, detail="Couldn't translate that word.")
    text = "".join(block.text for block in response.content if block.type == "text").strip()
    if not text:
        raise HTTPException(status_code=502, detail="Translation came back empty.")
    return text

def give_definition(line: str, target_word: str) -> WordDefinition:
    prompt = (
        f'Provide a brief definition of the Spanish word "{target_word}" '
        f'as it is used in this line: "{line}"\n\n'
        "In 'translation', give the English translation of the word. In 'definition', give a brief definition of the word in Spanish, one or two sentences. "
    )
    try:
        # parse() enforces the WordDefinition schema, so both fields always come back.
        response = claude.messages.parse(
            model="claude-haiku-5-5",
            max_tokens=2048,
            output_config={"effort": "low"},
            output_format=WordDefinition,
            messages=[{"role": "user", "content": prompt}],
        )
    except anthropic.RateLimitError:
        raise HTTPException(status_code=429, detail="Too many definition requests. Try again shortly.")
    except anthropic.APIStatusError as e:
        raise HTTPException(status_code=502, detail=f"Definition request failed: {e.message}")
    except anthropic.APIConnectionError:
        raise HTTPException(status_code=502, detail="Couldn't reach the definition service.")

    if response.stop_reason == "refusal":
        raise HTTPException(status_code=422, detail="Couldn't provide a definition for that word.")
    if response.stop_reason == "max_tokens" or response.parsed_output is None:
        raise HTTPException(status_code=502, detail="Definition came back incomplete.")
    return response.parsed_output

def translate_line(line: str) -> LineTranslation:
    prompt = (
        f'Translate this Spanish line into natural English:\n"{line}"\n\n'
        "In `translation`, give only the English translation. In `explanation`, "
        "give a brief note for a Spanish learner (idioms, slang, or grammar worth "
        "noticing) in one or two sentences."
    )
    try:
        # parse() enforces the LineTranslation schema and returns it validated.
        response = claude.messages.parse(
            model="claude-haiku-5-5",
            max_tokens=2048,
            output_config={"effort": "low"},
            output_format=LineTranslation,
            messages=[{"role": "user", "content": prompt}],
        )
    except anthropic.RateLimitError:
        raise HTTPException(status_code=429, detail="Too many translation requests. Try again shortly.")
    except anthropic.APIStatusError as e:
        raise HTTPException(status_code=502, detail=f"Translation failed: {e.message}")
    except anthropic.APIConnectionError:
        raise HTTPException(status_code=502, detail="Couldn't reach the translation service.")

    if response.stop_reason == "refusal":
        raise HTTPException(status_code=422, detail="Couldn't translate that line.")
    if response.stop_reason == "max_tokens" or response.parsed_output is None:
        raise HTTPException(status_code=502, detail="Translation came back incomplete.")
    return response.parsed_output

# API endpoint to get transcript
@app.post("/transcript")
def get_transcript(request: TranscriptRequest):
    video_id = get_video_id(request.url)
    lines = fetch_transcript(video_id)

    return {
        "videoId": video_id,
        "lines": lines,
    }

# API endpoint to get translation for single word
@app.post("/translate")
def get_translation(request: TranslationRequest):
    translated_word = translate_word(request.line, request.target_word)
    return {"translated_word": translated_word}

# API endpoint to get translation for entire line
@app.post("/translate_line")
def get_line_translation(request: LineTranslationRequest):
    result = translate_line(request.line)
    return {"translated_line": result.translation, "explanation": result.explanation}

# API endpoint to get definition for single word
@app.post("/define")
def get_definition(request: TranslationRequest):
    definition = give_definition(request.line, request.target_word)
    return {"translation": definition.translation, "definition": definition.definition}

# --- Saved words (local SQLite database) ------------------------------------

# Save a clicked word, or bump its click count if it's already saved
@app.post("/words")
def save_word(request: SavedWordRequest):
    return db.save_word(
        request.word.strip(),
        request.translation,
        request.definition,
        request.line,
        request.video_id,
    )

# List saved words, most recently clicked first
@app.get("/words")
def get_words():
    return {"words": db.list_words()}

# Remove a saved word
@app.delete("/words/{word_id}")
def remove_word(word_id: int):
    if not db.delete_word(word_id):
        raise HTTPException(status_code=404, detail="Word not found")
    return {"deleted": word_id}


# --- Video history (local SQLite database) ----------------------------------

# Record that a video was opened (adds it, or bumps times_opened / last_accessed)
@app.post("/videos")
def save_video(request: SavedVideoRequest):
    return db.save_video(request.video_id, request.title.strip())

# List watched videos, most recently accessed first
@app.get("/videos")
def get_videos():
    return {"videos": db.list_videos()}

# Remove a video from the history
@app.delete("/videos/{row_id}")
def remove_video(row_id: int):
    if not db.delete_video(row_id):
        raise HTTPException(status_code=404, detail="Video not found")
    return {"deleted": row_id}
