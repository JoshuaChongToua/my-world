import re

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.fragment import Fragment
from app.repositories.fragment_repository import FragmentRepository
from app.repositories.world_repository import WorldRepository
from app.schemas.fragment import FragmentCreate, FragmentUpdate


def _slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return slug or "fragment"


class FragmentService:
    def __init__(self, db: Session) -> None:
        self.repository = FragmentRepository(db)
        self.world_repository = WorldRepository(db)

    def list_fragments(
        self,
        *,
        world_id: int | None = None,
        masque: bool | None = None,
    ) -> list[Fragment]:
        return self.repository.list_filtered(world_id=world_id, masque=masque)

    def get_fragment(self, item_id: int) -> Fragment:
        item = self.repository.get_by_id(item_id)
        if not item:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Fragment #{item_id} introuvable",
            )
        return item

    def create_fragment(self, payload: FragmentCreate) -> Fragment:
        if not self.world_repository.get_by_id(payload.world_id):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"World #{payload.world_id} introuvable",
            )
        if not payload.slug or not payload.slug.strip():
            payload = payload.model_copy(update={"slug": _slugify(payload.name)})
        return self.repository.create(payload)

    def update_fragment(self, item_id: int, payload: FragmentUpdate) -> Fragment:
        item = self.get_fragment(item_id)
        if payload.world_id is not None and not self.world_repository.get_by_id(payload.world_id):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"World #{payload.world_id} introuvable",
            )
        return self.repository.update(item, payload)

    def delete_fragment(self, item_id: int) -> None:
        item = self.get_fragment(item_id)
        self.repository.delete(item)
