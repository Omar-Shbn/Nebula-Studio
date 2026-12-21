"""Collects models from every configured provider."""

import asyncio

from app.schemas import ModelInfo, ModelsResponse, ProviderStatus
from app.services.providers import ProviderError, ProviderFactory


async def list_all_models(providers: ProviderFactory) -> ModelsResponse:
    """Ask every provider at once; one provider being down doesn't hide the others.

    - At least one provider answered: 200, with failed providers marked unavailable.
    - Every provider failed: the first provider error is raised (handled as a 502).
    - Anything that isn't a ProviderError is a bug and is re-raised, never hidden.
    """
    all_providers = providers.all()

    # return_exceptions=True: each failure comes back as a value in the list
    # instead of cancelling the other requests.
    results = await asyncio.gather(
        *(provider.list_models() for provider in all_providers),
        return_exceptions=True,
    )

    models: list[ModelInfo] = []
    statuses: list[ProviderStatus] = []
    errors: list[ProviderError] = []

    for provider, result in zip(all_providers, results, strict=True):
        if isinstance(result, ProviderError):
            errors.append(result)
            statuses.append(
                ProviderStatus(name=provider.name, available=False, error=result.message)
            )
        elif isinstance(result, BaseException):
            raise result  # a bug, not a provider being down
        else:
            models.extend(result)
            statuses.append(ProviderStatus(name=provider.name, available=True))

    if errors and len(errors) == len(all_providers):
        raise errors[0]

    models.sort(key=lambda m: (m.provider, m.name))
    return ModelsResponse(models=models, providers=statuses)
