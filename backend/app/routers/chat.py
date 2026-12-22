from collections.abc import AsyncIterator
from contextlib import aclosing

from fastapi import APIRouter
from collections.abc import AsyncGenerator
from fastapi.responses import StreamingResponse

from app.dependencies import ProviderFactoryDep
from app.schemas import ChatRequest, ErrorResponse, StreamEvent

router = APIRouter(tags=["chat"])


@router.post(
    "/chat",
    response_class=StreamingResponse,
    responses={
        200: {
            "content": {"application/x-ndjson": {}},
            "description": "One JSON event per line: token events, then done (or error)",
        },
        400: {"model": ErrorResponse, "description": "Unknown provider"},
        404: {"model": ErrorResponse, "description": "Model not found"},
        502: {"model": ErrorResponse, "description": "Provider unreachable or failed"},
    },
)
async def chat(body: ChatRequest, providers: ProviderFactoryDep) -> StreamingResponse:
    """Stream a reply as NDJSON events."""
    provider = providers.get(body.provider)  # UnknownProvider -> 400

    # Step 1 of open_chat: connect and check. Errors raise here, before the
    # response starts, so the exception handlers can still send 404/502.
    stream = await provider.open_chat(body.model, body.messages)

    return StreamingResponse(
        to_ndjson(stream),
        media_type="application/x-ndjson",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


async def to_ndjson(events: AsyncGenerator[StreamEvent, None]) -> AsyncGenerator[str, None]:
    """Turn events into lines of JSON.

    aclosing() guarantees the provider's stream is closed when this generator
    ends for any reason, including the client disconnecting (Stop). Without it,
    the provider's `finally` would only run whenever Python cleaned it up, and
    the model could keep generating until then.
    """
    async with aclosing(events):
        async for event in events:
            yield event.model_dump_json(exclude_none=True) + "\n"
