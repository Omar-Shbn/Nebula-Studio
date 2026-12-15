from typing import Annotated

from fastapi import Depends, Request

from app.services.providers import ProviderFactory


def get_provider_factory(request: Request) -> ProviderFactory:
    """The ProviderFactory built in the lifespan."""
    return request.app.state.providers

ProviderFactoryDep = Annotated[ProviderFactory, Depends(get_provider_factory)]
