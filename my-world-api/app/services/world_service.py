from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.fragment import Fragment
from app.models.world import World
from app.repositories.fragment_repository import FragmentRepository
from app.repositories.world_repository import WorldRepository
from app.schemas.world import WorldCreate, WorldUpdate
from app.services.media_storage import (
    MediaStorageError,
    delete_media_file_by_url,
    delete_world_media_dir,
    ensure_world_media_dir,
    save_world_media_file,
)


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

    def list_world_fragments(
        self, id: int, *, masque: bool | None = None
    ) -> list[Fragment]:
        self.get_world(id)
        return self.fragment_repository.list_filtered(world_id=id, masque=masque)

    def create_world(self, payload: WorldCreate) -> World:
        existing = self.repository.get_by_slug(payload.slug)
        if existing:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Slug déjà existant",
            )
        world = self.repository.create(payload)
        try:
            ensure_world_media_dir(world.slug)
        except MediaStorageError as exc:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=str(exc),
            ) from exc
        return world

    def update_world(self, id: int, payload: WorldUpdate) -> World:
        world = self.get_world(id)
        old_media_url = world.media_url
        if payload.slug is not None and payload.slug != world.slug:
            existing = self.repository.get_by_slug(payload.slug)
            if existing and existing.id != id:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Slug déjà existant",
                )
        slug_changed = payload.slug is not None and payload.slug != world.slug
        updated = self.repository.update(world, payload)

        if old_media_url and updated.media_url != old_media_url:
            delete_media_file_by_url(old_media_url)

        if slug_changed:
            try:
                ensure_world_media_dir(updated.slug)
            except MediaStorageError as exc:
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail=str(exc),
                ) from exc
        return updated

    def upload_world_media(
        self, id: int, filename: str | None, data: bytes
    ) -> World:
        world = self.get_world(id)
        old_media_url = world.media_url
        try:
            public_url = save_world_media_file(world.slug, filename, data)
        except MediaStorageError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=str(exc),
            ) from exc

        try:
            updated = self.repository.update(world, WorldUpdate(media_url=public_url))
        except Exception:
            # Roll back newly written file if DB commit fails
            delete_media_file_by_url(public_url)
            raise

        if old_media_url and old_media_url != public_url:
            delete_media_file_by_url(old_media_url)
        return updated

    def delete_world_media(self, id: int) -> World:
        world = self.get_world(id)
        old_media_url = world.media_url
        updated = self.repository.update(world, WorldUpdate(media_url=None))
        if old_media_url:
            delete_media_file_by_url(old_media_url)
        return updated

    def delete_world(self, id: int) -> None:
        world = self.get_world(id)
        world_slug = world.slug
        referenced_urls = [
            url
            for url in [world.media_url, *(f.media_url for f in world.fragments)]
            if url
        ]
        self.repository.delete(world)

        delete_world_media_dir(world_slug)
        for url in referenced_urls:
            delete_media_file_by_url(url)
