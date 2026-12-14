"""Looks up provider adapters by name.

The lifespan builds the providers once at startup and hands them to the
factory; routes ask the factory for the provider a request needs.
"""

from collections.abc import Iterable

from .base import Provider
from .errors import UnknownProvider


class ProviderFactory:
    def __init__(self, providers: Iterable[Provider]) -> None:
        self._providers: dict[str, Provider] = {}
        for provider in providers:
            if provider.name in self._providers:
                # A configuration mistake: fail at startup, not mid-request.
                raise ValueError(f"Two providers are named '{provider.name}'.")
            self._providers[provider.name] = provider

    def get(self, name: str) -> Provider:
        """Return the provider with this name, or raise UnknownProvider."""
        try:
            return self._providers[name]
        except KeyError:
            raise UnknownProvider(name) from None

    def all(self) -> list[Provider]:
        """Every configured provider, e.g. to list all models."""
        return list(self._providers.values())
