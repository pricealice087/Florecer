from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from youtube_transcript_api import YouTubeTranscriptApi
import re

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class TranscriptRequest(BaseModel):
    url: str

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

@app.post("/transcript")
def get_transcript(request: TranscriptRequest):
    video_id = get_video_id(request.url)
    lines = fetch_transcript(video_id)

    return {
        "videoId": video_id,
        "lines": lines,
    }