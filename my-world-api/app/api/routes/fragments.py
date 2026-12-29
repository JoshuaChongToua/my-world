from fastapi import APIRouter, Depends, File, Query, Response, UploadFile, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin
from app.core.database import get_db
from app.models.user import User
from app.schemas.fragment import FragmentCreate, FragmentOut, FragmentUpdate
from app.services.fragment_service import FragmentService

router = APIRouter(prefix="/fragments", tags=["fragments"])


def get_fragment_service(db: Session = Depends(get_db)) -> FragmentService:
    return FragmentService(db)


@router.get("", response_model=list[FragmentOut])
def list_fragments(
    world_id: int | None = Query(default=None),
    masque: bool | None = Query(default=None),
    service: FragmentService = Depends(get_fragment_service),
):
    return service.list_fragments(world_id=world_id, masque=masque)


@router.get("/{id}", response_model=FragmentOut)
def get_fragment(id: int, service: FragmentService = Depends(get_fragment_service)):
    return service.get_fragment(id)


@router.post("", response_model=FragmentOut, status_code=status.HTTP_201_CREATED)
def create_fragment(
    payload: FragmentCreate,
    service: FragmentService = Depends(get_fragment_service),
    _admin: User = Depends(get_current_admin),
):
    return service.create_fragment(payload)


@router.patch("/{id}", response_model=FragmentOut)
def update_fragment(
    id: int,
    payload: FragmentUpdate,
    service: FragmentService = Depends(get_fragment_service),
    _admin: User = Depends(get_current_admin),
):
    return service.update_fragment(id, payload)


@router.post("/{id}/upload", response_model=FragmentOut)
async def upload_fragment_media(
    id: int,
    file: UploadFile = File(...),
    service: FragmentService = Depends(get_fragment_service),
    _admin: User = Depends(get_current_admin),
):
    data = await file.read()
    return service.upload_fragment_media(id, file.filename, data)


@router.delete("/{id}/media", response_model=FragmentOut)
def delete_fragment_media(
    id: int,
    service: FragmentService = Depends(get_fragment_service),
    _admin: User = Depends(get_current_admin),
):
    return service.delete_fragment_media(id)


@router.delete("/{id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_fragment(
    id: int,
    service: FragmentService = Depends(get_fragment_service),
    _admin: User = Depends(get_current_admin),
) -> Response:
    service.delete_fragment(id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
