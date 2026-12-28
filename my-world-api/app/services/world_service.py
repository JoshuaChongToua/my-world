from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.fragment import Fragment
from app.models.world import World
from app.repositories.fragment_repository import FragmentRepository
from app.repositories.world_repository import WorldRepository
from app.schemas.world import WorldCreate, WorldUpdate


class WorldService:
    def __init__(self, db: Session) -> None:
        self.repository = WorldRepository(db)
        self.fragment_repository = FragmentRepository(db)

    def list_worlds(self, *, masque: bool | None = None) -> list[World]:
        return self.repository.get_all(masque=masque)

    def get_world(self, id: int) -> World:
        world = self.repository.get_by_id(id)
        if not world:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"World #{id} introuvable",
            )
        return world

    def get_world_by_slug(self, slug: str) -> World:
        world = self.repository.get_by_slug(slug)
        if not world:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"World '{slug}' introuvable",
            )
        return world

    def list_world_fragments(self, id: int, *, masque: bool | None = None) -> list[Fragment]:
        self.get_world(id)
        return self.fragment_repository.list_filtered(world_id=id, masque=masque)

    def create_world(self, payload: WorldCreate) -> World:
        existing = self.repository.get_by_slug(payload.slug)
        if existing:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Slug déjà existant",
            )
        return self.repository.create(payload)

    def update_world(self, id: int, payload: WorldUpdate) -> World:
        world = self.get_world(id)
        return self.repository.update(world, payload)

    def delete_world(self, id: int) -> None:
        world = self.get_world(id)
        self.repository.delete(world)
