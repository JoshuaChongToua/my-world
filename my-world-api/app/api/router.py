from fastapi import APIRouter

from app.api.routes import health, worlds, fragments

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(worlds.router)
api_router.include_router(fragments.router)
