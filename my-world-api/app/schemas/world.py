from pydantic import BaseModel, ConfigDict, Field


class FragmentInWorld(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    slug: str
    description: str | None = None
    world_id: int
    masque: bool = False


class WorldBase(BaseModel):
    slug: str = Field(..., min_length=1, max_length=100)
    title: str = Field(..., min_length=1, max_length=150)
    subtitle: str | None = Field(default=None, max_length=255)
    masque: bool = False


class WorldCreate(WorldBase):
    pass


class WorldUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=150)
    subtitle: str | None = Field(default=None, max_length=255)
    slug: str | None = Field(default=None, max_length=255)
    masque: bool | None = None


class WorldOut(WorldBase):
    id: int
    fragments: list[FragmentInWorld] = Field(default_factory=list)

    model_config = ConfigDict(from_attributes=True)
