# Shared fixtures for the backend tests.
#
# No test calls the real Claude API or YouTube: `fake_claude` replaces the
# Claude client and `fake_youtube` replaces the transcript API. Each test gets
# its own empty SQLite database in a temp folder, so backend/florecer.db is
# never touched.
import os
import sys
import tempfile
from pathlib import Path
from types import SimpleNamespace

import pytest

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))

# main.py builds the Claude client and creates the database at import time.
# Give it a dummy key and a throwaway database path before it's imported.
os.environ.setdefault("ANTHROPIC_API_KEY", "test-key")
import db  # noqa: E402

db.DB_PATH = Path(tempfile.mkdtemp()) / "import.db"

import main  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402


@pytest.fixture(autouse=True)
def temp_db(tmp_path, monkeypatch):
    """A fresh, empty database for every test."""
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "test.db")
    db.init_db()
    return db.DB_PATH


@pytest.fixture
def client():
    return TestClient(main.app)


class FakeMessages:
    """Stands in for claude.messages. Set `.result` to the response to return,
    or `.error` to an exception to raise. Records the kwargs of every call."""

    def __init__(self):
        self.result = None
        self.error = None
        self.calls = []

    def _respond(self, **kwargs):
        self.calls.append(kwargs)
        if self.error:
            raise self.error
        return self.result

    create = _respond
    parse = _respond


@pytest.fixture
def fake_claude(monkeypatch):
    messages = FakeMessages()
    monkeypatch.setattr(main, "claude", SimpleNamespace(messages=messages))
    return messages


def text_response(text, stop_reason="end_turn"):
    """A messages.create() response with one text block."""
    return SimpleNamespace(stop_reason=stop_reason, content=[SimpleNamespace(type="text", text=text)])


def parsed_response(parsed, stop_reason="end_turn"):
    """A messages.parse() response."""
    return SimpleNamespace(stop_reason=stop_reason, parsed_output=parsed, content=[])


@pytest.fixture
def fake_youtube(monkeypatch):
    """Replaces YouTubeTranscriptApi. Set `.items` to the transcript snippets,
    or `.error` to an exception to raise."""
    state = SimpleNamespace(items=[], error=None, requested=None)

    class FakeApi:
        def fetch(self, video_id, languages):
            state.requested = (video_id, languages)
            if state.error:
                raise state.error
            return state.items

    monkeypatch.setattr(main, "YouTubeTranscriptApi", FakeApi)
    return state


def snippet(text, start, duration):
    return SimpleNamespace(text=text, start=start, duration=duration)
