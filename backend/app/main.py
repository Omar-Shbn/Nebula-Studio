from contextlib import asynccontextmanager

import httpx
import uvicorn
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.config import settings
from app.db import check_database, engine
from app.routers import api_router
from app.services.providers import (
    ModelNotFound,
    ProviderError,
    ProviderFactory,
    UnknownProvider,
)
from app.services.providers.ollama import OllamaProvider


@asynccontextmanager
async def lifespan(app: FastAPI):

    await check_database()

    http_client = httpx.AsyncClient(
        timeout=httpx.Timeout(connect=5, read=None, write=30, pool=5),
    )
    app.state.providers = ProviderFactory(
        [OllamaProvider(http_client, base_url=settings.OLLAMA_URL)]
    )

    yield

    # -- shutdown --
    await http_client.aclose()
    await engine.dispose()


app = FastAPI(title="Nebula Studio", lifespan=lifespan)

def error_response(message: str, status_code: int) -> JSONResponse:
    return JSONResponse({"error": message}, status_code=status_code)


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(_request: Request, exc: StarletteHTTPException):
    return error_response(str(exc.detail), exc.status_code)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(_request: Request, exc: RequestValidationError):
    problems = "; ".join(
        f"{'.'.join(str(p) for p in err['loc'][1:]) or 'body'}: {err['msg']}"
        for err in exc.errors()
    )
    return error_response(f"Invalid request: {problems}", 422)


# Provider errors. The most specific matching handler wins, so ModelNotFound and
# UnknownProvider get their own codes and every other ProviderError becomes 502.
@app.exception_handler(ModelNotFound)
async def model_not_found_handler(_request: Request, exc: ModelNotFound):
    return error_response(exc.message, 404)


@app.exception_handler(UnknownProvider)
async def unknown_provider_handler(_request: Request, exc: UnknownProvider):
    return error_response(exc.message, 400)


@app.exception_handler(ProviderError)
async def provider_error_handler(_request: Request, exc: ProviderError):
    return error_response(exc.message, 502)


app.include_router(api_router, prefix="/api")


if __name__ == "__main__":
    uvicorn.run("app.main:app", host="127.0.0.1", port=8000, reload=True)
