from pydantic import BaseModel, ConfigDict, Field

from app.core.validation import SLUG_PATTERN


class FragmentInWorld(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    slug: str
    description: str | None = None
    media_url: str | None = None
    world_id: int
    masque: bool = False


class WorldBase(BaseModel):
    slug: str = Field(..., min_length=1, max_length=100)
    title: str = Field(..., min_length=1, max_length=150)
    subtitle: str | None = Field(default=None, max_length=255)
    media_url: str | None = Field(default=None, max_length=255)
    masque: bool = False


class WorldCreate(WorldBase):
    slug: str = Field(
        ...,
        min_length=1,
        max_length=100,
        pattern=SLUG_PATTERN,
        description="Slug URL-safe (ex: seoul-night)",
    )


class WorldUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=150)
    subtitle: str | None = Field(default=None, max_length=255)
    media_url: str | None = Field(default=None, max_length=255)
    slug: str | None = Field(
        default=None,
        min_length=1,
        max_length=100,
        pattern=SLUG_PATTERN,
    )
    masque: bool | None = None


class WorldOut(WorldBase):
    id: int
    fragments: list[FragmentInWorld] = Field(default_factory=list)

    model_config = ConfigDict(from_attributes=True)
