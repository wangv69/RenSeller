"""Small OpenRouter client for structured answers. Secrets stay on the server."""
import json
import os
from typing import TypeVar
from urllib.request import Request, urlopen

from pydantic import BaseModel

URL = "https://openrouter.ai/api/v1/chat/completions"
DEFAULT_MODEL = "google/gemini-2.5-flash-lite"
MAX_RESPONSE_BYTES = 1024 * 1024
TIMEOUT_SECONDS = 30

Model = TypeVar("Model", bound=BaseModel)


class OpenRouterError(Exception):
    """The provider could not be reached or answered badly. Never carries provider details."""


def configured() -> bool:
    return bool(os.environ.get("OPENROUTER_API_KEY", "").strip())


def complete(
    *,
    system: str,
    content: str | list[dict],
    schema_name: str,
    schema: dict,
    response_model: type[Model],
    max_tokens: int,
) -> Model | None:
    """Return the parsed answer, None when the model gave nothing usable, or raise OpenRouterError."""
    payload = {
        "model": os.environ.get("OPENROUTER_MODEL", "").strip() or DEFAULT_MODEL,
        "max_tokens": max_tokens,
        "temperature": 0,
        "provider": {"require_parameters": True},
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": content}],
        "response_format": {"type": "json_schema", "json_schema": {"name": schema_name, "strict": True, "schema": schema}},
    }
    request = Request(
        URL,
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {os.environ['OPENROUTER_API_KEY'].strip()}"},
        method="POST",
    )
    try:
        with urlopen(request, timeout=TIMEOUT_SECONDS) as result:
            raw = result.read(MAX_RESPONSE_BYTES + 1)
        if len(raw) > MAX_RESPONSE_BYTES:
            raise ValueError("Response too large")
        body = json.loads(raw)
    except (OSError, ValueError):
        # Do not chain: remote errors can carry URLs or credentials.
        raise OpenRouterError("OpenRouter request failed") from None
    return parse_reply(body, response_model)


def parse_reply(body: object, response_model: type[Model]) -> Model | None:
    choices = body.get("choices") if isinstance(body, dict) else None
    if not isinstance(choices, list) or len(choices) != 1:
        return None
    choice = choices[0]
    if not isinstance(choice, dict) or choice.get("finish_reason") != "stop":
        return None
    message = choice.get("message")
    if not isinstance(message, dict) or message.get("refusal") or message.get("tool_calls"):
        return None
    content = message.get("content")
    if not isinstance(content, str):
        return None
    try:
        return response_model.model_validate_json(content)
    except ValueError:
        return None
