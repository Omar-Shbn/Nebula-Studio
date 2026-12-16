from fastapi import APIRouter

from . import catalog, chat

api_router = APIRouter()
api_router.include_router(catalog.router)
api_router.include_router(chat.router)
