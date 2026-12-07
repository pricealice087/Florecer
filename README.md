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
- **My Words** (`/words`) lists every word you've clicked, with its
  translation, definition, the line you saw it in, and a link back to the
  video.
- **History** (`/history`) lists the videos you've watched, with thumbnails
  and when you last watched each one.
- Accepts `youtube.com/watch?v=`, `youtu.be/`, `/embed/` and `/shorts/` links.
- The player page is sized to fit a laptop screen without scrolling.

## Project structure

```
learn-spanish/
├── backend/                  FastAPI server: transcripts and Claude-powered translations
│   ├── main.py
│   ├── db.py                 SQLite storage: clicked words and video history
│   ├── requirements.txt
│   ├── requirements-dev.txt  Adds pytest for the tests
│   └── tests/                pytest suite (Claude and YouTube are faked)
└── frontend/florecer/        Vite frontend (plain JavaScript)
    ├── index.html
    └── src/
        ├── main.js           Routing, home page, loading transcripts
        ├── header.js         Header: logo, YouTube link form, My Words / History links
        ├── pages.js          My Words and History pages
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

### Saved words

Every word you click is saved in a local SQLite database,
`backend/florecer.db`, which is created automatically the first time the
backend starts. Each word is stored once, case-insensitively. Clicking it
again increases `times_clicked` and updates the line, video, translation and
definition to the latest click. The database file is in `.gitignore`.

- `POST /words` saves a click. The frontend sends this after each definition
  loads.

  ```json
  {
    "word": "playa",
    "translation": "beach",
    "definition": "Franja de arena...",
    "line": "Vamos a la playa mañana.",
    "video_id": "VIDEO_ID"
  }
  ```

- `GET /words` lists saved words, most recently clicked first:

  ```json
  {
    "words": [
      {
        "id": 1, "word": "playa", "translation": "beach",
        "definition": "Franja de arena...", "line": "Vamos a la playa mañana.",
        "video_id": "VIDEO_ID", "times_clicked": 2,
        "first_clicked": "2026-12-07 14:27:10", "last_clicked": "2026-12-07 14:31:02"
      }
    ]
  }
  ```

- `DELETE /words/{id}` removes a word. Returns `404` if there's no word with
  that id.

### Video history

The same database keeps a history of the videos you've watched. Each video is
stored once. Opening it again increases `times_opened` and updates
`last_accessed`. The frontend records a video when the YouTube player
finishes loading, because that's when the video's title is known.

- `POST /videos` records a visit: `{ "video_id": "VIDEO_ID", "title": "Video title" }`.
  If `title` is empty, a title already saved for that video is kept.
- `GET /videos` lists videos, most recently accessed first:

  ```json
  {
    "videos": [
      {
        "id": 1, "video_id": "VIDEO_ID", "title": "Video title",
        "times_opened": 2,
        "first_accessed": "2026-12-07 14:31:42", "last_accessed": "2026-12-07 15:02:10"
      }
    ]
  }
  ```

- `DELETE /videos/{id}` removes a video from the history. Returns `404` if
  there's no video with that id.

Times are stored in UTC.

## Testing

The backend has a pytest suite in `backend/tests/`. The tests replace the
Claude API and YouTube with fakes, so they need no API key, make no network
calls and cost nothing. Each test uses its own temporary database, so your
`florecer.db` is never touched.

```bash
cd backend
pip install -r requirements-dev.txt
python -m pytest
```

- `test_transcript.py`: YouTube URL parsing, transcript fetching and `/transcript`.
- `test_translation.py`: `translate_word`, `give_definition` and
  `translate_line`, including how refusals, rate limits, API errors and
  incomplete answers become HTTP errors, and their endpoints.
- `test_db.py`: the saved-words and video-history database and the `/words`
  and `/videos` endpoints.

## Notes and limitations

- The video must have Spanish captions, either uploaded or auto-generated.
- Each translation, definition or explanation is one Claude API call and is
  billed to your API key. The frontend caches answers while the page is open,
  so looking up the same word in the same line again is free and instant.
- The highlighted line can be up to about 0.2 seconds behind the video,
  because the page checks the playback time 5 times a second.
- YouTube sometimes blocks transcript requests from cloud servers
- YouTube captions may be auto-generated, and may contain innacuracies.
- Translation currently takes a few seconds to get a response back. Translating each word ahead of time and cacheing the response is an option but in real use the portion of words users need to translate is much smaller than the portion of words they already know, making this not worth the cost. 

## Future Steps

I just added:

- A database of previously clicked words, to note vocabulary to practice
- A history tab to find recently watched videos
- Ability to export vocabulary to 3rd party flash card services, such as Quizlet

In the future I want to add:
- Photos and GIFs to the repo
- A model evaluation of Claude Haiku, especially evaluating reigonal slang across different dialects
- Cache hit and cost per video metrics
