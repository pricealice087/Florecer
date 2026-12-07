# Local SQLite database: the words the user has clicked, and the videos
# they've watched.
#
# words:  each word is stored once (case-insensitive). Clicking it again bumps
#         times_clicked and updates the latest context: line, video,
#         translation, definition.
# videos: each video is stored once. Opening it again bumps times_opened and
#         last_accessed.
import sqlite3
from contextlib import contextmanager
from pathlib import Path

DB_PATH = Path(__file__).parent / "florecer.db"

SCHEMA = """
CREATE TABLE IF NOT EXISTS words (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    word          TEXT NOT NULL,
    word_key      TEXT NOT NULL UNIQUE,  -- lowercased word, for de-duplication
    translation   TEXT NOT NULL,
    definition    TEXT NOT NULL,
    line          TEXT NOT NULL,         -- subtitle line it was last clicked in
    video_id      TEXT NOT NULL,
    times_clicked INTEGER NOT NULL DEFAULT 1,
    first_clicked TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now')),
    last_clicked  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now'))
);

CREATE TABLE IF NOT EXISTS videos (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    video_id       TEXT NOT NULL UNIQUE,  -- YouTube video id
    title          TEXT NOT NULL,
    times_opened   INTEGER NOT NULL DEFAULT 1,
    first_accessed TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now')),
    last_accessed  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now'))
);
"""

VIDEO_COLUMNS = "id, video_id, title, times_opened, first_accessed, last_accessed"

# UTC with milliseconds, e.g. 2026-12-07 14:31:42.123. Second resolution made
# two clicks in the same second tie, which broke the most-recent-first order.
NOW = "strftime('%Y-%m-%d %H:%M:%f', 'now')"

COLUMNS = "id, word, translation, definition, line, video_id, times_clicked, first_clicked, last_clicked"


@contextmanager
def connect():
    # One short-lived connection per call: FastAPI runs sync endpoints in a
    # thread pool, and sqlite3 connections shouldn't be shared across threads.
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def init_db():
    with connect() as conn:
        conn.executescript(SCHEMA)


def save_word(word, translation, definition, line, video_id):
    with connect() as conn:
        conn.execute(
            """
            INSERT INTO words (word, word_key, translation, definition, line, video_id, first_clicked, last_clicked)
            VALUES (?, ?, ?, ?, ?, ?, {NOW}, {NOW})
            ON CONFLICT(word_key) DO UPDATE SET
                word          = excluded.word,
                translation   = excluded.translation,
                definition    = excluded.definition,
                line          = excluded.line,
                video_id      = excluded.video_id,
                times_clicked = times_clicked + 1,
                last_clicked  = {NOW}
            """.format(NOW=NOW),
            (word, word.lower(), translation, definition, line, video_id),
        )
        row = conn.execute(f"SELECT {COLUMNS} FROM words WHERE word_key = ?", (word.lower(),)).fetchone()
        return dict(row)


def list_words():
    with connect() as conn:
        rows = conn.execute(f"SELECT {COLUMNS} FROM words ORDER BY last_clicked DESC, id DESC").fetchall()
        return [dict(r) for r in rows]


def delete_word(word_id):
    with connect() as conn:
        return conn.execute("DELETE FROM words WHERE id = ?", (word_id,)).rowcount > 0


def save_video(video_id, title):
    with connect() as conn:
        conn.execute(
            """
            INSERT INTO videos (video_id, title, first_accessed, last_accessed) VALUES (?, ?, {NOW}, {NOW})
            ON CONFLICT(video_id) DO UPDATE SET
                -- keep the old title if this visit didn't get one
                title         = CASE WHEN excluded.title <> '' THEN excluded.title ELSE videos.title END,
                times_opened  = times_opened + 1,
                last_accessed = {NOW}
            """.format(NOW=NOW),
            (video_id, title),
        )
        row = conn.execute(f"SELECT {VIDEO_COLUMNS} FROM videos WHERE video_id = ?", (video_id,)).fetchone()
        return dict(row)


def list_videos():
    with connect() as conn:
        rows = conn.execute(f"SELECT {VIDEO_COLUMNS} FROM videos ORDER BY last_accessed DESC, id DESC").fetchall()
        return [dict(r) for r in rows]


def delete_video(row_id):
    with connect() as conn:
        return conn.execute("DELETE FROM videos WHERE id = ?", (row_id,)).rowcount > 0
