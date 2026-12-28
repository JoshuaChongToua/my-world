from sqlalchemy.orm import selectinload

from app.models.world import World
from app.repositories.base_repository import BaseRepository
from app.schemas.world import WorldCreate, WorldUpdate


class WorldRepository(BaseRepository[World, WorldCreate, WorldUpdate]):
    model = World

    def get_all(
        self,
        *,
        masque: bool | None = None,
        skip: int = 0,
        limit: int = 100,
    ) -> list[World]:
        query = self.db.query(World).options(selectinload(World.fragments))
        if masque is not None:
            query = query.filter(World.masque == masque)
        return query.order_by(World.id.asc()).offset(skip).limit(limit).all()

    def get_by_id(self, item_id: int) -> World | None:
        return (
            self.db.query(World)
            .options(selectinload(World.fragments))
            .filter(World.id == item_id)
            .first()
        )

    def get_by_slug(self, slug: str) -> World | None:
        return (
            self.db.query(World)
            .options(selectinload(World.fragments))
            .filter(World.slug == slug)
            .first()
        )
