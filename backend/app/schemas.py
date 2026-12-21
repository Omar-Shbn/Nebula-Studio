from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field


Role = Literal["system", "user", "assistant", "tool"]
class ChatMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Role
    content: str


class ChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    provider: str = Field(default="ollama", min_length=1)
    model: str = Field(min_length=1, examples=["llama3.2:latest"])
    messages: list[ChatMessage] = Field(min_length=1)


# ---------------------------------------------------------------------------
# Models list
# ---------------------------------------------------------------------------
class ProviderStatus(BaseModel):
    name: str
    available: bool
    error: str | None = None 

class ModelInfo(BaseModel):
    name: str
    provider: str = "ollama"
    size: int | None = None  # bytes on disk
    family: str | None = None
    parameter_size: str | None = None  # e.g. "8.0B"
    quantization: str | None = None  # e.g. "Q4_K_M"


class ModelsResponse(BaseModel):
    models: list[ModelInfo]
    providers: list[ProviderStatus]

# ---------------------------------------------------------------------------
# Errors
# ---------------------------------------------------------------------------


class ErrorResponse(BaseModel):
    error: str


# ---------------------------------------------------------------------------
# Stream events (one JSON object per line of the /api/chat response)
# ---------------------------------------------------------------------------


class ChatStats(BaseModel):
    prompt_tokens: int | None = None
    output_tokens: int | None = None
    total_ms: int | None = None
    tokens_per_second: float | None = None


class TokenEvent(BaseModel):
    type: Literal["token"] = "token"
    content: str


class DoneEvent(BaseModel):
    type: Literal["done"] = "done"
    stats: ChatStats = Field(default_factory=ChatStats)


class ErrorEvent(BaseModel):
    type: Literal["error"] = "error"
    message: str


StreamEvent = Annotated[TokenEvent | DoneEvent | ErrorEvent, Field(discriminator="type")]
