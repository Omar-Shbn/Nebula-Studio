"""Ollama adapter: translates between Ollama's HTTP API and the app's schemas."""
import json
from collections.abc import AsyncIterator, Sequence, AsyncGenerator
from typing import Any

import httpx

from app.schemas import (
    ChatMessage,
    ChatStats,
    DoneEvent,
    ErrorEvent,
    ModelInfo,
    StreamEvent,
    TokenEvent,
)

from .base import Provider
from .errors import ModelNotFound, ProviderError, ProviderUnavailable

# Listing models is quick, so it gets a short read timeout even though the
# shared client has none (chat replies need unlimited time between chunks).
LIST_MODELS_TIMEOUT = httpx.Timeout(10.0)


class OllamaProvider(Provider):
    name = "ollama"

    def __init__(self, client: httpx.AsyncClient, base_url: str) -> None:
        # The client is shared and owned by the app's lifespan (which also closes
        # it), so this class never configures or closes it. Everything specific
        # to Ollama, like its address, lives here instead.
        self._client = client
        self._base_url = base_url.rstrip("/")

    async def list_models(self) -> list[ModelInfo]:
        try:
            response = await self._client.get(
                f"{self._base_url}/api/tags", timeout=LIST_MODELS_TIMEOUT
            )
            response.raise_for_status()
            data = response.json()
        except httpx.TransportError as err:  # connection refused, timeouts, ...
            raise ProviderUnavailable(self.name, str(err) or type(err).__name__) from err
        except httpx.HTTPStatusError as err:
            raise ProviderError(
                f"Ollama returned {err.response.status_code} when listing models.",
                provider=self.name,
            ) from err
        except ValueError as err:  # body wasn't valid JSON
            raise ProviderError("Ollama sent an invalid models list.", provider=self.name) from err

        models = [
            self._to_model_info(raw)
            for raw in data.get("models", [])
            if isinstance(raw, dict) and raw.get("name")
        ]
        return sorted(models, key=lambda m: m.name)

    async def open_chat(
        self, model: str, messages: Sequence[ChatMessage]
    ) -> AsyncGenerator[StreamEvent, None]:
        # --- Step 1: connect and check the status. Errors raise here, before
        # anything is streamed, so the route can still answer with a 404/502.
        request = self._client.build_request(
            "POST",
            f"{self._base_url}/api/chat",
            json={
                "model": model,
                "messages": self._to_ollama_messages(messages),
                "stream": True,
            },
        )
        try:
            # stream=True: return as soon as the status and headers arrive,
            # without reading the body (the model's reply) yet.
            response = await self._client.send(request, stream=True)
        except httpx.TransportError as err:
            raise ProviderUnavailable(self.name, str(err) or type(err).__name__) from err

        if response.status_code != 200:
            try:
                message = await self._read_error(response)
            finally:
                await response.aclose()  # hand the connection back to the pool
            if response.status_code == 404:
                raise ModelNotFound(model, self.name)
            raise ProviderError(
                f"Ollama returned {response.status_code}: {message}", provider=self.name
            )

        # --- Step 2: the stream. The status is already sent by the time this
        # runs, so every failure becomes an ErrorEvent instead of an exception.
        async def events() -> AsyncGenerator[StreamEvent, None]:
            try:
                async for line in response.aiter_lines():
                    if not line.strip():
                        continue
                    try:
                        data = json.loads(line)
                    except ValueError:
                        yield ErrorEvent(message="Ollama sent an unreadable line.")
                        return

                    if data.get("error"):
                        yield ErrorEvent(message=str(data["error"]))
                        return

                    content = (data.get("message") or {}).get("content")
                    if content:
                        yield TokenEvent(content=content)

                    if data.get("done"):
                        yield DoneEvent(stats=self._to_stats(data))
                        return

                # The lines ran out without a done:true line.
                yield ErrorEvent(message="Ollama ended the stream unexpectedly.")
            except httpx.HTTPError as err:
                # e.g. the connection dropped halfway. (Exception subclasses only:
                # CancelledError/GeneratorExit from Stop pass through untouched.)
                yield ErrorEvent(message=f"Lost connection to Ollama: {err or type(err).__name__}")
            finally:
                # Runs on completion, on error, and when the client stops reading
                # (Stop button / disconnect): closing the response stops generation.
                await response.aclose()

        return events()

    # --- Helpers ------------------------------------------------------------

    @staticmethod
    def _to_ollama_messages(messages: Sequence[ChatMessage]) -> list[dict[str, str]]:
        return [{"role": m.role, "content": m.content} for m in messages]

    @staticmethod
    async def _read_error(response: httpx.Response) -> str:
        """Ollama's error message from an error response, or the raw body."""
        body = (await response.aread()).decode(errors="replace").strip()
        try:
            return str(json.loads(body)["error"])
        except (ValueError, KeyError, TypeError):
            return body or "no details"

    @staticmethod
    def _to_stats(data: dict[str, Any]) -> ChatStats:
        """Ollama reports durations in nanoseconds."""
        output_tokens = data.get("eval_count")
        eval_ns = data.get("eval_duration")
        total_ns = data.get("total_duration")
        return ChatStats(
            prompt_tokens=data.get("prompt_eval_count"),
            output_tokens=output_tokens,
            total_ms=round(total_ns / 1e6) if total_ns else None,
            tokens_per_second=(
                round(output_tokens / (eval_ns / 1e9), 1) if output_tokens and eval_ns else None
            ),
        )
    def _to_model_info(self, raw: dict[str, Any]) -> ModelInfo:
        """Convert one entry of Ollama's /api/tags response into a ModelInfo."""
        details = raw.get("details") or {}
        return ModelInfo(
            name=raw["name"],
            provider=self.name,
            size=raw.get("size"),
            family=details.get("family"),
            parameter_size=details.get("parameter_size"),
            quantization=details.get("quantization_level"),
        )
