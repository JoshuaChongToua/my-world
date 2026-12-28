from typing import Any, Generic, TypeVar

from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.database import Base

ModelT = TypeVar("ModelT", bound=Base)
CreateSchemaT = TypeVar("CreateSchemaT", bound=BaseModel)
UpdateSchemaT = TypeVar("UpdateSchemaT", bound=BaseModel)


class BaseRepository(Generic[ModelT, CreateSchemaT, UpdateSchemaT]):
    model: type[ModelT]

    def __init__(self, db: Session) -> None:
        self.db = db

    def get_all(self, *, skip: int = 0, limit: int = 100) -> list[ModelT]:
        return (
            self.db.query(self.model)
            .order_by(self.model.id.asc())
            .offset(skip)
            .limit(limit)
            .all()
        )

    def filter_by(self, *, skip: int = 0, limit: int = 100, **filters: Any) -> list[ModelT]:
        query = self.db.query(self.model)
        for field, value in filters.items():
            if value is not None:
                query = query.filter(getattr(self.model, field) == value)
        return query.order_by(self.model.id.asc()).offset(skip).limit(limit).all()

    def get_by_id(self, item_id: int) -> ModelT | None:
        return self.db.query(self.model).filter(self.model.id == item_id).first()

    def create(self, payload: CreateSchemaT) -> ModelT:
        instance = self.model(**payload.model_dump())
        self.db.add(instance)
        self.db.commit()
        self.db.refresh(instance)
        return instance

    def update(self, instance: ModelT, payload: UpdateSchemaT) -> ModelT:
        for field, value in payload.model_dump(exclude_unset=True).items():
            setattr(instance, field, value)
        self.db.commit()
        self.db.refresh(instance)
        return instance

    def delete(self, instance: ModelT) -> None:
        self.db.delete(instance)
        self.db.commit()
