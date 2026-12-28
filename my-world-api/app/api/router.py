from fastapi import APIRouter

from app.api.routes import auth, fragments, health, worlds

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(worlds.router)
api_router.include_router(fragments.router)
