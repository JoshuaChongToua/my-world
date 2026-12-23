from pydantic import BaseModel, ConfigDict, Field


class WorldBase(BaseModel):
    slug: str = Field(..., min_length=1, max_length=100)
    title: str = Field(..., min_length=1, max_length=150)
    subtitle: str | None = Field(default=None, max_length=255)


class WorldCreate(WorldBase):
    pass


class WorldUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=150)
    subtitle: str | None = Field(default=None, max_length=255)


class WorldOut(WorldBase):
    id: int

    model_config = ConfigDict(from_attributes=True)
