from fastapi import APIRouter

router = APIRouter(tags=["ollama"])
from fastapi import APIRouter

from app.dependencies import ProviderFactoryDep
from app.schemas import ErrorResponse, ModelsResponse

router = APIRouter(tags=["models"])


@router.get(
    "/models",
    response_model=ModelsResponse,
    responses={502: {"model": ErrorResponse, "description": "A provider can't be reached"}},
)
async def list_models(providers: ProviderFactoryDep) -> ModelsResponse:
    """Every model from every configured provider."""
    models = []
    for provider in providers.all():
        models.extend(await provider.list_models())
    return ModelsResponse(models=models)
