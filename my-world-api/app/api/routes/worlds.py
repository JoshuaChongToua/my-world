from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.schemas.world import WorldCreate, WorldOut, WorldUpdate
from app.services.world_service import WorldService

router = APIRouter(prefix="/worlds", tags=["worlds"])


def get_world_service(db: Session = Depends(get_db)) -> WorldService:
    return WorldService(db)


@router.get("", response_model=list[WorldOut])
def list_worlds(service: WorldService = Depends(get_world_service)):
    return service.list_worlds()


@router.get("/{slug}", response_model=WorldOut)
def get_world(slug: str, service: WorldService = Depends(get_world_service)):
    return service.get_world(slug)


@router.post("", response_model=WorldOut, status_code=status.HTTP_201_CREATED)
def create_world(
    payload: WorldCreate,
    service: WorldService = Depends(get_world_service),
):
    return service.create_world(payload)


@router.patch("/{slug}", response_model=WorldOut)
def update_world(
    slug: str,
    payload: WorldUpdate,
    service: WorldService = Depends(get_world_service),
):
    return service.update_world(slug, payload)


@router.delete("/{slug}", status_code=status.HTTP_204_NO_CONTENT)
def delete_world(
    slug: str,
    service: WorldService = Depends(get_world_service),
) -> Response:
    service.delete_world(slug)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
