"""Currency exchanges: money moved between two currencies of the same user."""
from datetime import date
from typing import List, Optional
from uuid import UUID

from sqlalchemy.orm import Session

from app.models.db_models import CambioMoneda
from app.repositories.cierre_mensual_repository import CierreMensualRepository


class CambioMonedaRepository:
    def __init__(self, db: Session):
        self.db = db

    def list(self, usuario_id: UUID, desde: Optional[date] = None, hasta: Optional[date] = None) -> List[dict]:
        query = self.db.query(CambioMoneda).filter(CambioMoneda.usuario_id == usuario_id)
        if desde:
            query = query.filter(CambioMoneda.fecha >= desde)
        if hasta:
            query = query.filter(CambioMoneda.fecha <= hasta)
        return [c.to_dict() for c in query.order_by(CambioMoneda.fecha.desc(), CambioMoneda.creado_en.desc())]

    def get(self, usuario_id: UUID, cambio_id: UUID) -> Optional[CambioMoneda]:
        return (
            self.db.query(CambioMoneda)
            .filter(CambioMoneda.usuario_id == usuario_id, CambioMoneda.id == cambio_id)
            .first()
        )

    def create(self, usuario_id: UUID, data: dict) -> dict:
        CierreMensualRepository(self.db).assert_fechas_abiertas(usuario_id, [data["fecha"]])
        cambio = CambioMoneda(usuario_id=usuario_id, **data)
        self.db.add(cambio)
        self.db.commit()
        self.db.refresh(cambio)
        return cambio.to_dict()

    def delete(self, cambio: CambioMoneda) -> None:
        CierreMensualRepository(self.db).assert_fechas_abiertas(cambio.usuario_id, [cambio.fecha])
        self.db.delete(cambio)
        self.db.commit()
