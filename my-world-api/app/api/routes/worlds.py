from fastapi import APIRouter, Depends, File, Query, Response, UploadFile, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin
from app.core.database import get_db
from app.models.user import User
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
    _admin: User = Depends(get_current_admin),
):
    return service.create_world(payload)


@router.patch("/{id}", response_model=WorldOut)
def update_world(
    id: int,
    payload: WorldUpdate,
    service: WorldService = Depends(get_world_service),
    _admin: User = Depends(get_current_admin),
):
    return service.update_world(id, payload)


@router.post("/{id}/upload", response_model=WorldOut)
async def upload_world_media(
    id: int,
    file: UploadFile = File(...),
    service: WorldService = Depends(get_world_service),
    _admin: User = Depends(get_current_admin),
):
    data = await file.read()
    return service.upload_world_media(id, file.filename, data)


@router.delete("/{id}/media", response_model=WorldOut)
def delete_world_media(
    id: int,
    service: WorldService = Depends(get_world_service),
    _admin: User = Depends(get_current_admin),
):
    return service.delete_world_media(id)


@router.delete("/{id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_world(
    id: int,
    service: WorldService = Depends(get_world_service),
    _admin: User = Depends(get_current_admin),
) -> Response:
    service.delete_world(id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
