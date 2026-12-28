from sqlalchemy import Integer, String, ForeignKey, Boolean, false
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class Fragment(Base):
    __tablename__ = "fragments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    slug: Mapped[str] = mapped_column(String(150), nullable=False)
    description: Mapped[str | None] = mapped_column(String(255), nullable=True)
    media_url: Mapped[str | None] = mapped_column(String(255), nullable=True)
    world_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("worlds.id", ondelete="CASCADE"), nullable=False, index=True
    )
    world: Mapped["World"] = relationship(back_populates="fragments")
    masque: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=false())