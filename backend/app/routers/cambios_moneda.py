"""
Currency exchange API.

An exchange lowers the balance of one currency and raises the balance of another.
It is neither income nor an expense, so it never changes those totals.

GET    /             Exchanges, newest first; optional ?desde=YYYY-MM-DD&hasta=YYYY-MM-DD
POST   /             Record an exchange (409 when its month is closed)
DELETE /{cambio_id}  Undo it (409 when its month is closed)
"""
from datetime import date
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.core.dependencies import CurrentUser
from app.database import get_db
from app.repositories.cambio_moneda_repository import CambioMonedaRepository
from app.schemas.cambios_moneda import CambioMonedaCreate

router = APIRouter()


@router.get("")
@router.get("/", include_in_schema=False)
def list_cambios(
    current_user: CurrentUser,
    desde: Optional[date] = Query(None),
    hasta: Optional[date] = Query(None),
    db: Session = Depends(get_db),
):
    return CambioMonedaRepository(db).list(current_user.id, desde, hasta)


@router.post("", status_code=status.HTTP_201_CREATED)
@router.post("/", status_code=status.HTTP_201_CREATED, include_in_schema=False)
def create_cambio(data: CambioMonedaCreate, current_user: CurrentUser, db: Session = Depends(get_db)):
    return CambioMonedaRepository(db).create(current_user.id, data.model_dump())


@router.delete("/{cambio_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_cambio(cambio_id: UUID, current_user: CurrentUser, db: Session = Depends(get_db)):
    repo = CambioMonedaRepository(db)
    cambio = repo.get(current_user.id, cambio_id)
    if not cambio:
        raise HTTPException(status_code=404, detail="Cambio de moneda no encontrado")
    repo.delete(cambio)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
