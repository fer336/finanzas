"""
Net worth (patrimonio) API.

GET    /                 Net worth per currency for a month (default: current month)
GET    /items            Manually recorded assets and liabilities
POST   /items            Record an asset or liability
PATCH  /items/{item_id}  Update it
DELETE /items/{item_id}  Delete it
"""
from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.core.dependencies import CurrentUser
from app.database import get_db
from app.repositories.patrimonio_repository import PatrimonioRepository
from app.schemas.patrimonio import PatrimonioItemCreate, PatrimonioItemUpdate, check_categoria

router = APIRouter()

MES_PATTERN = r"^\d{4}-(0[1-9]|1[0-2])$"
NOT_FOUND = "Bien o deuda no encontrado"


def _hoy() -> date:
    return date.today()


@router.get("")
@router.get("/", include_in_schema=False)
def get_patrimonio(
    current_user: CurrentUser,
    mes: str = Query(None, pattern=MES_PATTERN, description="Mes YYYY-MM (default: mes actual)"),
    db: Session = Depends(get_db),
):
    return PatrimonioRepository(db).resumen(current_user.id, mes or _hoy().strftime("%Y-%m"))


@router.get("/items")
def list_items(current_user: CurrentUser, db: Session = Depends(get_db)):
    return PatrimonioRepository(db).list_items(current_user.id)


@router.post("/items", status_code=status.HTTP_201_CREATED)
def create_item(data: PatrimonioItemCreate, current_user: CurrentUser, db: Session = Depends(get_db)):
    return PatrimonioRepository(db).create_item(current_user.id, data.model_dump())


@router.patch("/items/{item_id}")
def update_item(
    item_id: UUID, data: PatrimonioItemUpdate, current_user: CurrentUser, db: Session = Depends(get_db)
):
    repo = PatrimonioRepository(db)
    item = repo.get_item(current_user.id, item_id)
    if not item:
        raise HTTPException(status_code=404, detail=NOT_FOUND)
    changes = data.model_dump(exclude_unset=True)
    for field in ("tipo", "nombre", "categoria", "moneda", "monto"):
        if field in changes and changes[field] is None:
            raise HTTPException(status_code=422, detail=f"{field} no puede ser nulo")
    try:
        check_categoria(changes.get("tipo", item.tipo), changes.get("categoria", item.categoria))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return repo.update_item(item, changes)


@router.delete("/items/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_item(item_id: UUID, current_user: CurrentUser, db: Session = Depends(get_db)):
    repo = PatrimonioRepository(db)
    item = repo.get_item(current_user.id, item_id)
    if not item:
        raise HTTPException(status_code=404, detail=NOT_FOUND)
    repo.delete_item(item)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
