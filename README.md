# 🌸 Florecer

This is a personal project, created as a tool to help myself practice Spanish. I wanted a way to quickly look up words I didn't know while watching content without having to switch between tabs. 

This is a personal webapp designed to help native English speakers watch YouTube content in Spanish. 

## Features

- Plays the video with the current subtitle line in large text underneath, and
  a transcript beside it that scrolls to keep the current line highlighted.
- Click a transcript line to jump the video to that point. **Previous line**,
  **Replay line** and **Next line** buttons step through the subtitles.
- **Hover** over a word in the subtitle to see its English translation in a
  tooltip. The translation takes the whole line into account.
- **Click** a word to open it in the word card: the Spanish word, its English
  translation and a short definition.
- **Explain in Context** in the word card translates the whole line and adds
  a short note on idioms, slang or grammar worth noticing.
- Load another video from the search bar in the header without going back to
  the home page.
- Accepts `youtube.com/watch?v=`, `youtu.be/`, `/embed/` and `/shorts/` links.
- The player page is sized to fit a laptop screen without scrolling.

## Project structure

```
learn-spanish/
├── backend/                  FastAPI server: transcripts and Claude-powered translations
│   ├── main.py
│   └── requirements.txt
└── frontend/florecer/        Vite frontend (plain JavaScript)
    ├── index.html
    └── src/
        ├── main.js           Routing, home page, loading transcripts
        ├── header.js         Player-page header: logo and YouTube link form
        ├── player.js         Video, subtitles, word card, hover translations, transcript
        └── style.css
```

## Requirements

- Python 3.10+
- Node.js 20+
- An Anthropic API key (used for translations, definitions, and explanations)

## Running locally

Run the backend and the frontend in two separate terminals.

### 1. Backend (port 8000)

Set your API key as the `ANTHROPIC_API_KEY` environment variable.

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
captions, and click **Start learning**.

## API

All endpoints take and return JSON. Errors come back as
`{ "detail": "message" }` with the status code listed for each endpoint.

### `POST /transcript`

Fetches a video's Spanish transcript.

```json
{ "url": "https://www.youtube.com/watch?v=VIDEO_ID" }
```

```json
{
  "videoId": "VIDEO_ID",
  "lines": [
    { "text": "Hola a todos", "start": 0.0, "duration": 2.5 }
  ]
}
```

`start` and `duration` are in seconds. The server asks for captions in `es`
first and then `es-419` (Latin American Spanish). Returns `400` if the URL
isn't a YouTube link it recognizes, and `500` if it can't get a transcript.

### `POST /translate`

Translates one word, using the line it appears in as context. Used for the
hover tooltips.

```json
{ "line": "Vamos a la playa mañana.", "target_word": "playa" }
```

```json
{ "translated_word": "beach" }
```

### `POST /define`

Gives a word's English translation and a short definition, in Spanish. Used
by the word card.

```json
{ "line": "Vamos a la playa mañana.", "target_word": "playa" }
```

```json
{
  "translation": "beach",
  "definition": "Franja de arena situada a la orilla del mar..."
}
```

### `POST /translate_line`

Translates a whole line and explains it for a learner. Used by
**Explain in Context**.

```json
{ "line": "¿Qué onda, güey?" }
```

```json
{
  "translated_line": "What's up, dude?",
  "explanation": "\"¿Qué onda?\" is a casual Mexican greeting..."
}
```

The three translation endpoints call Claude Haiku 5.5 (`claude-haiku-5-5`) at
low effort. `/define` and `/translate_line` use structured outputs, so the
response always has both fields. They return `429` when rate limited, `422`
if Claude declines the request, and `502` if the Claude API call fails or
returns an incomplete answer.

## Notes and limitations

- The video must have Spanish captions, either uploaded or auto-generated.
- Each translation, definition or explanation is one Claude API call and is
  billed to your API key. The frontend caches answers while the page is open,
  so looking up the same word in the same line again is free and instant.
- The highlighted line can be up to about 0.2 seconds behind the video,
  because the page checks the playback time 5 times a second.
- YouTube sometimes blocks transcript requests from cloud servers
- YouTube captions may be auto-generated, and may contain innacuracies.

## Future Steps

This is currently the first iteration. In the future, I want to add:

- A database of previously clicked words, to note vocabulary to practice
- A history tab to find recently watched videos
- Ability to export vocabulary to 3rd party flash card services, such as Quizlet
