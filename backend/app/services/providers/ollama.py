"""Ollama adapter: translates between Ollama's HTTP API and the app's schemas."""

from collections.abc import AsyncIterator, Sequence
from typing import Any

import httpx

from app.schemas import ChatMessage, ModelInfo, StreamEvent

from .base import Provider
from .errors import ProviderError, ProviderUnavailable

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
    ) -> AsyncIterator[StreamEvent]:
        # Temporary: the ABC requires this method to exist. Implemented in task 6.
        raise NotImplementedError("OllamaProvider.open_chat is not implemented yet")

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
