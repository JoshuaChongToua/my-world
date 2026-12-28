from sqlalchemy import Integer, String, Boolean, false
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class World(Base):
    __tablename__ = "worlds"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    slug: Mapped[str] = mapped_column(String(100), unique=True, index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(150), nullable=False)
    subtitle: Mapped[str | None] = mapped_column(String(255), nullable=True)
    media_url: Mapped[str | None] = mapped_column(String(255), nullable=True)
    fragments: Mapped[list["Fragment"]] = relationship(
        back_populates="world", cascade="all, delete-orphan"
    )
    masque: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=false())