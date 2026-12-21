from fastapi import APIRouter

router = APIRouter(tags=["ollama"])
from fastapi import APIRouter
from app.services.models import list_all_models

from app.dependencies import ProviderFactoryDep
from app.schemas import ErrorResponse, ModelsResponse

router = APIRouter(tags=["models"])


@router.get(
    "/models",
    response_model=ModelsResponse,
    responses={502: {"model": ErrorResponse, "description": "Every provider is unreachable"}},
)
async def list_models(providers: ProviderFactoryDep) -> ModelsResponse:
    """Every model from every configured provider, plus each provider's status."""
    return await list_all_models(providers)
