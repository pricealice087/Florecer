# translate_word, give_definition and translate_line, with Claude faked out.
import anthropic
import httpx
import pytest
from fastapi import HTTPException

import main
from conftest import parsed_response, text_response

LINE = "Vamos a la playa mañana."
REQUEST = httpx.Request("POST", "https://api.anthropic.com/v1/messages")


def api_error(cls, status):
    return cls("boom", response=httpx.Response(status, request=REQUEST), body=None)


# Every Claude-calling function, with a way to call it and the kind of
# response a successful call returns.
CALLERS = {
    "translate_word": (lambda: main.translate_word(LINE, "playa"), lambda: text_response("beach")),
    "give_definition": (
        lambda: main.give_definition(LINE, "playa"),
        lambda: parsed_response(main.WordDefinition(translation="beach", definition="Orilla del mar.")),
    ),
    "translate_line": (
        lambda: main.translate_line(LINE),
        lambda: parsed_response(main.LineTranslation(translation="Let's go to the beach tomorrow.", explanation="...")),
    ),
}


# --- translate_word ----------------------------------------------------------

def test_translate_word_returns_trimmed_text(fake_claude):
    fake_claude.result = text_response("  beach \n")
    assert main.translate_word(LINE, "playa") == "beach"


def test_translate_word_prompt_and_settings(fake_claude):
    fake_claude.result = text_response("beach")
    main.translate_word(LINE, "playa")

    call = fake_claude.calls[0]
    assert call["model"] == "claude-haiku-5-5"
    assert call["output_config"] == {"effort": "low"}
    prompt = call["messages"][0]["content"]
    assert '"playa"' in prompt and LINE in prompt


def test_translate_word_joins_text_blocks_and_skips_others(fake_claude):
    from types import SimpleNamespace as NS

    fake_claude.result = NS(
        stop_reason="end_turn",
        content=[NS(type="thinking", thinking=""), NS(type="text", text="the "), NS(type="text", text="beach")],
    )
    assert main.translate_word(LINE, "playa") == "the beach"


def test_translate_word_empty_answer_is_502(fake_claude):
    fake_claude.result = text_response("   ")
    with pytest.raises(HTTPException) as exc:
        main.translate_word(LINE, "playa")
    assert exc.value.status_code == 502


# --- give_definition / translate_line ---------------------------------------

def test_give_definition_returns_parsed_output(fake_claude):
    definition = main.WordDefinition(translation="beach", definition="Orilla del mar.")
    fake_claude.result = parsed_response(definition)

    assert main.give_definition(LINE, "playa") == definition
    call = fake_claude.calls[0]
    assert call["output_format"] is main.WordDefinition
    assert call["model"] == "claude-haiku-5-5"


def test_translate_line_returns_parsed_output(fake_claude):
    result = main.LineTranslation(translation="Let's go to the beach tomorrow.", explanation="'Vamos a' = let's.")
    fake_claude.result = parsed_response(result)

    assert main.translate_line(LINE) == result
    call = fake_claude.calls[0]
    assert call["output_format"] is main.LineTranslation
    assert LINE in call["messages"][0]["content"]


@pytest.mark.parametrize("name", ["give_definition", "translate_line"])
def test_structured_output_cut_off_is_502(fake_claude, name):
    call, _ = CALLERS[name]
    fake_claude.result = parsed_response(None, stop_reason="max_tokens")
    with pytest.raises(HTTPException) as exc:
        call()
    assert exc.value.status_code == 502


@pytest.mark.parametrize("name", ["give_definition", "translate_line"])
def test_structured_output_missing_is_502(fake_claude, name):
    call, _ = CALLERS[name]
    fake_claude.result = parsed_response(None)
    with pytest.raises(HTTPException) as exc:
        call()
    assert exc.value.status_code == 502


# --- error handling shared by all three ---------------------------------------

@pytest.mark.parametrize("name", CALLERS)
def test_refusal_is_422(fake_claude, name):
    call, ok = CALLERS[name]
    response = ok()
    response.stop_reason = "refusal"
    fake_claude.result = response
    with pytest.raises(HTTPException) as exc:
        call()
    assert exc.value.status_code == 422


@pytest.mark.parametrize("name", CALLERS)
@pytest.mark.parametrize(
    "error, status",
    [
        (api_error(anthropic.RateLimitError, 429), 429),
        (api_error(anthropic.AuthenticationError, 401), 502),
        (api_error(anthropic.InternalServerError, 500), 502),
        (anthropic.APIConnectionError(request=REQUEST), 502),
    ],
    ids=["rate-limit", "auth", "server-error", "connection"],
)
def test_api_errors_map_to_http_errors(fake_claude, name, error, status):
    call, _ = CALLERS[name]
    fake_claude.error = error
    with pytest.raises(HTTPException) as exc:
        call()
    assert exc.value.status_code == status


# --- endpoints ----------------------------------------------------------------

def test_translate_endpoint(client, fake_claude):
    fake_claude.result = text_response("beach")
    r = client.post("/translate", json={"line": LINE, "target_word": "playa"})
    assert r.status_code == 200
    assert r.json() == {"translated_word": "beach"}


def test_define_endpoint(client, fake_claude):
    fake_claude.result = parsed_response(main.WordDefinition(translation="beach", definition="Orilla del mar."))
    r = client.post("/define", json={"line": LINE, "target_word": "playa"})
    assert r.status_code == 200
    assert r.json() == {"translation": "beach", "definition": "Orilla del mar."}


def test_translate_line_endpoint(client, fake_claude):
    fake_claude.result = parsed_response(main.LineTranslation(translation="Let's go.", explanation="Note."))
    r = client.post("/translate_line", json={"line": LINE})
    assert r.status_code == 200
    assert r.json() == {"translated_line": "Let's go.", "explanation": "Note."}


def test_translate_line_endpoint_needs_only_line(client, fake_claude):
    fake_claude.result = parsed_response(main.LineTranslation(translation="x", explanation="y"))
    assert client.post("/translate_line", json={"line": LINE}).status_code == 200
    assert client.post("/translate_line", json={}).status_code == 422


@pytest.mark.parametrize("path", ["/translate", "/define"])
def test_word_endpoints_require_target_word(client, fake_claude, path):
    assert client.post(path, json={"line": LINE}).status_code == 422
    assert fake_claude.calls == []


def test_endpoint_passes_through_error_status_and_detail(client, fake_claude):
    fake_claude.error = api_error(anthropic.RateLimitError, 429)
    r = client.post("/define", json={"line": LINE, "target_word": "playa"})
    assert r.status_code == 429
    assert "Too many" in r.json()["detail"]
