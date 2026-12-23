from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.world import World
from app.repositories.world_repository import WorldRepository
from app.schemas.world import WorldCreate, WorldUpdate


class WorldService:
    def __init__(self, db: Session) -> None:
        self.repository = WorldRepository(db)

    def list_worlds(self) -> list[World]:
        return self.repository.get_all()

    def get_world(self, slug: str) -> World:
        world = self.repository.get_by_slug(slug)
        if not world:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"World '{slug}' introuvable",
            )
        return world

    def create_world(self, payload: WorldCreate) -> World:
        existing = self.repository.get_by_slug(payload.slug)
        if existing:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Slug déjà existant",
            )
        return self.repository.create(payload)

    def update_world(self, slug: str, payload: WorldUpdate) -> World:
        world = self.get_world(slug)
        return self.repository.update(world, payload)

    def delete_world(self, slug: str) -> None:
        world = self.get_world(slug)
        self.repository.delete(world)
