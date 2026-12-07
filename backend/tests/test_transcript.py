import pytest
from fastapi import HTTPException

import main
from conftest import snippet


@pytest.mark.parametrize(
    "url",
    [
        "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        "https://youtube.com/watch?v=dQw4w9WgXcQ&t=42s",
        "https://www.youtube.com/watch?feature=share&v=dQw4w9WgXcQ",
        "https://youtu.be/dQw4w9WgXcQ",
        "https://youtu.be/dQw4w9WgXcQ?si=abc",
        "https://www.youtube.com/embed/dQw4w9WgXcQ",
        "https://www.youtube.com/shorts/dQw4w9WgXcQ",
    ],
)
def test_get_video_id_accepts_supported_links(url):
    assert main.get_video_id(url) == "dQw4w9WgXcQ"


def test_get_video_id_keeps_dashes_and_underscores():
    assert main.get_video_id("https://youtu.be/a-b_c-d_e-f") == "a-b_c-d_e-f"


@pytest.mark.parametrize(
    "url",
    ["", "not a url", "https://example.com/watch", "https://youtu.be/short", "https://vimeo.com/12345678"],
)
def test_get_video_id_rejects_other_urls(url):
    with pytest.raises(HTTPException) as exc:
        main.get_video_id(url)
    assert exc.value.status_code == 400


def test_fetch_transcript_returns_lines_and_asks_for_spanish(fake_youtube):
    fake_youtube.items = [snippet("Hola a todos", 0.0, 2.5), snippet("¿Qué tal?", 2.5, 1.2)]

    lines = main.fetch_transcript("dQw4w9WgXcQ")

    assert lines == [
        {"text": "Hola a todos", "start": 0.0, "duration": 2.5},
        {"text": "¿Qué tal?", "start": 2.5, "duration": 1.2},
    ]
    assert fake_youtube.requested == ("dQw4w9WgXcQ", ["es", "es-419"])


def test_fetch_transcript_errors_become_500(fake_youtube):
    fake_youtube.error = RuntimeError("No transcripts were found")

    with pytest.raises(HTTPException) as exc:
        main.fetch_transcript("dQw4w9WgXcQ")
    assert exc.value.status_code == 500
    assert "No transcripts" in exc.value.detail


def test_transcript_endpoint(client, fake_youtube):
    fake_youtube.items = [snippet("Hola", 1.0, 2.0)]

    r = client.post("/transcript", json={"url": "https://youtu.be/dQw4w9WgXcQ"})

    assert r.status_code == 200
    assert r.json() == {"videoId": "dQw4w9WgXcQ", "lines": [{"text": "Hola", "start": 1.0, "duration": 2.0}]}


def test_transcript_endpoint_rejects_bad_url(client, fake_youtube):
    r = client.post("/transcript", json={"url": "https://example.com"})
    assert r.status_code == 400
    assert r.json()["detail"] == "Invalid YouTube URL"
    assert fake_youtube.requested is None  # never reached YouTube


def test_transcript_endpoint_requires_url(client):
    assert client.post("/transcript", json={}).status_code == 422
