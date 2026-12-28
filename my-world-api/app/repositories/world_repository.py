from sqlalchemy.orm import Session

from app.models.world import World
from app.schemas.world import WorldCreate, WorldUpdate


class WorldRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def get_all(self) -> list[World]:
        return self.db.query(World).order_by(World.id.asc()).all()

    def get_by_slug(self, slug: str) -> World | None:
        return self.db.query(World).filter(World.slug == slug).first()

    def create(self, payload: WorldCreate) -> World:
        world = World(**payload.model_dump())
        self.db.add(world)
        self.db.commit()
        self.db.refresh(world)
        return world

    def update(self, world: World, payload: WorldUpdate) -> World:
        for field, value in payload.model_dump(exclude_unset=True).items():
            setattr(world, field, value)
        self.db.commit()
        self.db.refresh(world)
        return world

    def delete(self, world: World) -> None:
        self.db.delete(world)
        self.db.commit()
