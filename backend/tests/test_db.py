# The local SQLite database (db.py) and the /words and /videos endpoints.
import sqlite3
import time

import db

WORD = {
    "word": "Playa",
    "translation": "beach",
    "definition": "Orilla del mar.",
    "line": "Vamos a la playa.",
    "video_id": "dQw4w9WgXcQ",
}


# --- db.py: words ---------------------------------------------------------------

def test_init_db_creates_tables_and_is_repeatable(temp_db):
    db.init_db()  # running it again must not fail or wipe anything
    with sqlite3.connect(temp_db) as conn:
        tables = {row[0] for row in conn.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    assert {"words", "videos"} <= tables


def test_timestamps_have_milliseconds():
    saved = db.save_word(**WORD)
    assert len(saved["first_clicked"]) == len("2026-12-07 14:31:42.123")


def test_save_word_inserts_new_word():
    saved = db.save_word(**WORD)
    assert saved["word"] == "Playa"
    assert saved["translation"] == "beach"
    assert saved["times_clicked"] == 1
    assert saved["first_clicked"] == saved["last_clicked"]
    assert "word_key" not in saved  # internal column isn't exposed


def test_save_word_again_is_case_insensitive_and_updates_context():
    first = db.save_word(**WORD)
    pause()
    second = db.save_word(**{**WORD, "word": "playa", "line": "La playa está lejos.", "video_id": "zzzzzzzzzzz"})

    assert second["id"] == first["id"]
    assert second["times_clicked"] == 2
    assert second["word"] == "playa"
    assert second["line"] == "La playa está lejos."
    assert second["video_id"] == "zzzzzzzzzzz"
    assert second["first_clicked"] == first["first_clicked"]
    assert len(db.list_words()) == 1


def pause():
    """Timestamps have millisecond resolution; real clicks are further apart."""
    time.sleep(0.005)


def test_list_words_most_recent_first():
    db.save_word(**{**WORD, "word": "uno"})
    pause()
    db.save_word(**{**WORD, "word": "dos"})
    pause()
    db.save_word(**{**WORD, "word": "uno"})  # clicked again: moves to the top

    assert [w["word"] for w in db.list_words()] == ["uno", "dos"]


def test_list_words_empty():
    assert db.list_words() == []


def test_delete_word():
    saved = db.save_word(**WORD)
    assert db.delete_word(saved["id"]) is True
    assert db.list_words() == []
    assert db.delete_word(saved["id"]) is False


# --- db.py: videos ------------------------------------------------------------

def test_save_video_inserts_then_counts_visits():
    first = db.save_video("dQw4w9WgXcQ", "Aprende español")
    assert first["times_opened"] == 1
    assert first["title"] == "Aprende español"

    second = db.save_video("dQw4w9WgXcQ", "Aprende español (nuevo)")
    assert second["id"] == first["id"]
    assert second["times_opened"] == 2
    assert second["title"] == "Aprende español (nuevo)"
    assert second["first_accessed"] == first["first_accessed"]


def test_save_video_keeps_old_title_when_new_one_is_empty():
    db.save_video("dQw4w9WgXcQ", "Aprende español")
    assert db.save_video("dQw4w9WgXcQ", "")["title"] == "Aprende español"


def test_list_videos_most_recent_first_and_delete():
    a = db.save_video("aaaaaaaaaaa", "A")
    pause()
    db.save_video("bbbbbbbbbbb", "B")
    pause()
    db.save_video("aaaaaaaaaaa", "A")

    assert [v["title"] for v in db.list_videos()] == ["A", "B"]
    assert db.delete_video(a["id"]) is True
    assert [v["title"] for v in db.list_videos()] == ["B"]
    assert db.delete_video(a["id"]) is False


# --- endpoints ------------------------------------------------------------------

def test_words_endpoints(client):
    r = client.post("/words", json={**WORD, "word": "  Playa  "})
    assert r.status_code == 200
    saved = r.json()
    assert saved["word"] == "Playa"  # surrounding spaces are trimmed

    assert client.get("/words").json() == {"words": [saved]}

    assert client.delete(f"/words/{saved['id']}").json() == {"deleted": saved["id"]}
    assert client.get("/words").json() == {"words": []}
    assert client.delete(f"/words/{saved['id']}").status_code == 404


def test_words_endpoint_requires_all_fields(client):
    incomplete = {k: v for k, v in WORD.items() if k != "definition"}
    assert client.post("/words", json=incomplete).status_code == 422


def test_videos_endpoints(client):
    r = client.post("/videos", json={"video_id": "dQw4w9WgXcQ", "title": " Aprende español "})
    assert r.status_code == 200
    saved = r.json()
    assert saved["title"] == "Aprende español"

    # title is optional
    assert client.post("/videos", json={"video_id": "dQw4w9WgXcQ"}).json()["times_opened"] == 2

    videos = client.get("/videos").json()["videos"]
    assert len(videos) == 1 and videos[0]["title"] == "Aprende español"

    assert client.delete(f"/videos/{saved['id']}").status_code == 200
    assert client.delete(f"/videos/{saved['id']}").status_code == 404


def test_delete_with_non_numeric_id_is_422(client):
    assert client.delete("/words/abc").status_code == 422
    assert client.delete("/videos/abc").status_code == 422
