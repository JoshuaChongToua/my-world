from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.schemas.fragment import FragmentOut
from app.schemas.world import WorldCreate, WorldOut, WorldUpdate
from app.services.world_service import WorldService

router = APIRouter(prefix="/worlds", tags=["worlds"])


def get_world_service(db: Session = Depends(get_db)) -> WorldService:
    return WorldService(db)


@router.get("", response_model=list[WorldOut])
def list_worlds(
    masque: bool | None = Query(default=None),
    service: WorldService = Depends(get_world_service),
):
    return service.list_worlds(masque=masque)


@router.get("/slug/{slug}", response_model=WorldOut)
def get_world_by_slug(slug: str, service: WorldService = Depends(get_world_service)):
    return service.get_world_by_slug(slug)


@router.get("/{id}", response_model=WorldOut)
def get_world(id: int, service: WorldService = Depends(get_world_service)):
    return service.get_world(id)


@router.get("/{id}/fragments", response_model=list[FragmentOut])
def list_world_fragments(
    id: int,
    masque: bool | None = Query(default=None),
    service: WorldService = Depends(get_world_service),
):
    return service.list_world_fragments(id, masque=masque)


@router.post("", response_model=WorldOut, status_code=status.HTTP_201_CREATED)
def create_world(
    payload: WorldCreate,
    service: WorldService = Depends(get_world_service),
):
    return service.create_world(payload)


@router.patch("/{id}", response_model=WorldOut)
def update_world(
    id: int,
    payload: WorldUpdate,
    service: WorldService = Depends(get_world_service),
):
    return service.update_world(id, payload)


@router.delete("/{id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_world(
    id: int,
    service: WorldService = Depends(get_world_service),
) -> Response:
    service.delete_world(id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
