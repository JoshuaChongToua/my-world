import re

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.fragment import Fragment
from app.repositories.fragment_repository import FragmentRepository
from app.repositories.world_repository import WorldRepository
from app.schemas.fragment import FragmentCreate, FragmentUpdate
from app.services.media_storage import (
    MediaStorageError,
    delete_fragment_media_dir,
    delete_media_file_by_url,
    ensure_fragment_media_dir,
    save_fragment_media_file,
    validate_safe_slug,
)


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
        world = self.world_repository.get_by_id(payload.world_id)
        if not world:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"World #{payload.world_id} introuvable",
            )

        resolved_slug = (
            payload.slug.strip()
            if payload.slug and payload.slug.strip()
            else _slugify(payload.name)
        )
        try:
            validate_safe_slug(resolved_slug, "slug")
        except MediaStorageError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=str(exc),
            ) from exc

        payload = payload.model_copy(update={"slug": resolved_slug})
        fragment = self.repository.create(payload)

        try:
            ensure_fragment_media_dir(world.slug, fragment.slug)
        except MediaStorageError as exc:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=str(exc),
            ) from exc

        return fragment

    def update_fragment(self, item_id: int, payload: FragmentUpdate) -> Fragment:
        item = self.get_fragment(item_id)
        old_media_url = item.media_url
        target_world = item.world
        if payload.world_id is not None and payload.world_id != item.world_id:
            target_world = self.world_repository.get_by_id(payload.world_id)
            if not target_world:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"World #{payload.world_id} introuvable",
                )

        path_changed = (
            (payload.slug is not None and payload.slug != item.slug)
            or (payload.world_id is not None and payload.world_id != item.world_id)
        )
        updated = self.repository.update(item, payload)

        if old_media_url and updated.media_url != old_media_url:
            delete_media_file_by_url(old_media_url)

        if path_changed and target_world is not None:
            try:
                ensure_fragment_media_dir(target_world.slug, updated.slug)
            except MediaStorageError as exc:
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail=str(exc),
                ) from exc

        return updated

    def upload_fragment_media(
        self, item_id: int, filename: str | None, data: bytes
    ) -> Fragment:
        item = self.get_fragment(item_id)
        old_media_url = item.media_url
        world = item.world or self.world_repository.get_by_id(item.world_id)
        if not world:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"World #{item.world_id} introuvable",
            )
        try:
            public_url = save_fragment_media_file(world.slug, item.slug, filename, data)
        except MediaStorageError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=str(exc),
            ) from exc

        try:
            updated = self.repository.update(item, FragmentUpdate(media_url=public_url))
        except Exception:
            delete_media_file_by_url(public_url)
            raise

        if old_media_url and old_media_url != public_url:
            delete_media_file_by_url(old_media_url)
        return updated

    def delete_fragment_media(self, item_id: int) -> Fragment:
        item = self.get_fragment(item_id)
        old_media_url = item.media_url
        updated = self.repository.update(item, FragmentUpdate(media_url=None))
        if old_media_url:
            delete_media_file_by_url(old_media_url)
        return updated

    def delete_fragment(self, item_id: int) -> None:
        item = self.get_fragment(item_id)
        world_slug = item.world.slug if item.world else None
        fragment_slug = item.slug
        old_media_url = item.media_url

        self.repository.delete(item)

        if world_slug:
            delete_fragment_media_dir(world_slug, fragment_slug)
        if old_media_url:
            delete_media_file_by_url(old_media_url)
