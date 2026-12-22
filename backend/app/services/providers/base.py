"""What every model provider must look like.

Routers and main.py only ever see this file's interface and errors.
Provider-specific details (httpx, URLs, JSON formats) stay inside each adapter.
"""

from abc import ABC, abstractmethod
from collections.abc import AsyncIterator, Sequence

from app.schemas import ChatMessage, ModelInfo, StreamEvent

from collections.abc import AsyncGenerator, Sequence

# ---------------------------------------------------------------------------
# Interface
# ---------------------------------------------------------------------------


class Provider(ABC):
    """A source of models: Ollama now, hosted APIs later.

    Rules every adapter follows:
    - Inputs and outputs are the app's schemas only (ChatMessage in, StreamEvent out).
    - Failures are raised as the errors in /providers/errors.py , never as httpx/SDK exceptions.
    """

    #: Short id used by the factory and in ModelInfo.provider, e.g. "ollama".
    name: str

    @abstractmethod
    async def list_models(self) -> list[ModelInfo]:
        """Return the models this provider can run.

        Raises ProviderUnavailable if the provider can't be reached.
        """

    @abstractmethod
    async def open_chat(
        self, model: str, messages: Sequence[ChatMessage]
    ) -> AsyncGenerator[StreamEvent, None]:
        """Start a chat and return its event stream, in two steps.

        1. Awaiting this connects and checks the response status. Problems raise
           here (ModelNotFound, ProviderUnavailable, ProviderError), before any
           event is sent, so the route can still answer with a real 404/502.
        2. The returned iterator yields TokenEvents and ends with one DoneEvent.
           Once streaming has started the HTTP status is already sent, so a
           failure is yielded as an ErrorEvent instead of raised.

        Closing the iterator early (client disconnected / pressed Stop) must
        close the upstream connection, so the model stops generating.
        """
