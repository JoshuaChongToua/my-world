from pydantic import BaseModel, ConfigDict, Field


class WorldSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    slug: str
    title: str
    masque: bool = False


class FragmentBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=150)
    description: str | None = Field(default=None, max_length=255)
    slug: str | None = Field(default=None, max_length=150)
    masque: bool = False


class FragmentCreate(FragmentBase):
    world_id: int


class FragmentUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=150)
    description: str | None = Field(default=None, max_length=255)
    slug: str | None = Field(default=None, min_length=1, max_length=150)
    world_id: int | None = None
    masque: bool | None = None


class FragmentOut(FragmentBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    world_id: int
    world: WorldSummary | None = None
