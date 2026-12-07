# Florecer

Practice Spanish by watching YouTube videos. You paste a YouTube link, and the
app plays the video with its Spanish transcript underneath. The transcript
follows along as the video plays.

## Features

- Plays the video and shows the transcript below it.
- The current line appears in large text under the video, and the full
  transcript scrolls to keep the current line highlighted.
- Click any transcript line to jump the video to that point.
- Accepts `youtube.com/watch?v=`, `youtu.be/`, `/embed/` and `/shorts/` links.

## Project structure

```
learn-spanish/
├── backend/                 FastAPI server that fetches transcripts
│   ├── main.py
│   └── requirements.txt
└── frontend/learn-spanish/  Vite frontend (plain JavaScript)
    ├── index.html
    └── src/
        ├── main.js          Player, transcript sync, form
        └── style.css
```

## Requirements

- Python 3.10+
- Node.js 20+

## Running locally

Run the backend and the frontend in two separate terminals.

### 1. Backend (port 8000)

```bash
cd backend
python -m venv .venv
# Windows:      .venv\Scripts\activate
# macOS/Linux:  source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

### 2. Frontend (port 5173)

```bash
cd frontend/florecer
npm install
npm run dev
```

Open http://localhost:5173, paste the link to a YouTube video that has Spanish
captions, and click **Get Transcript**.

## API

### `POST /transcript`

Request:

```json
{ "url": "https://www.youtube.com/watch?v=VIDEO_ID" }
```

Response:

```json
{
  "videoId": "VIDEO_ID",
  "lines": [
    { "text": "Hola a todos", "start": 0.0, "duration": 2.5 }
  ]
}
```

`start` and `duration` are in seconds. The server asks for captions in `es`
first and then `es-419` (Latin American Spanish). It returns `400` if the URL
isn't a YouTube link it recognizes, and `500` if it can't get a transcript.

## Notes and limitations

- The video must have Spanish captions, either uploaded or auto-generated.
- The backend allows requests only from `http://localhost:5173`. If the
  frontend runs on a different address, change `allow_origins` in
  `backend/main.py`.
- The frontend calls the backend at `http://localhost:8000`, which is set in
  `src/main.js`.
- The highlighted line can be up to about 0.2 seconds behind the video,
  because the page checks the playback time 5 times a second.
- YouTube sometimes blocks transcript requests from cloud servers, so the
  backend works most reliably on your own computer.
