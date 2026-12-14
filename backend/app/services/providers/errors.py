# ---------------------------------------------------------------------------
# Errors
# ---------------------------------------------------------------------------


class ProviderError(Exception):
    """Base for every provider failure. Mapped to 502 unless a subclass says otherwise."""

    def __init__(self, message: str, *, provider: str | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.provider = provider


class ProviderUnavailable(ProviderError):
    """The provider can't be reached (connection refused, timeout). Mapped to 502."""

    def __init__(self, provider: str, detail: str = "") -> None:
        message = f"Can't reach {provider}."
        if detail:
            message += f" ({detail})"
        super().__init__(message, provider=provider)


class ModelNotFound(ProviderError):
    """The provider says the model doesn't exist. Mapped to 404."""

    def __init__(self, model: str, provider: str) -> None:
        super().__init__(f"Model '{model}' was not found on {provider}.", provider=provider)
        self.model = model

class UnknownProvider(ProviderError):
    """A request named a provider that isn't configured. Mapped to 400."""

    def __init__(self, name: str) -> None:
        super().__init__(f"Unknown provider '{name}'.", provider=name)
