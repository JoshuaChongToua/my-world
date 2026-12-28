from sqlalchemy.orm import selectinload

from app.models.fragment import Fragment
from app.repositories.base_repository import BaseRepository
from app.schemas.fragment import FragmentCreate, FragmentUpdate


class FragmentRepository(BaseRepository[Fragment, FragmentCreate, FragmentUpdate]):
    model = Fragment

    def get_all(self, *, skip: int = 0, limit: int = 100) -> list[Fragment]:
        return (
            self.db.query(Fragment)
            .options(selectinload(Fragment.world))
            .order_by(Fragment.id.asc())
            .offset(skip)
            .limit(limit)
            .all()
        )

    def list_filtered(
        self,
        *,
        world_id: int | None = None,
        masque: bool | None = None,
        skip: int = 0,
        limit: int = 100,
    ) -> list[Fragment]:
        query = self.db.query(Fragment).options(selectinload(Fragment.world))
        if world_id is not None:
            query = query.filter(Fragment.world_id == world_id)
        if masque is not None:
            query = query.filter(Fragment.masque == masque)
        return query.order_by(Fragment.id.asc()).offset(skip).limit(limit).all()

    def get_by_id(self, item_id: int) -> Fragment | None:
        return (
            self.db.query(Fragment)
            .options(selectinload(Fragment.world))
            .filter(Fragment.id == item_id)
            .first()
        )
