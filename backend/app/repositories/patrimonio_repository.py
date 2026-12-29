"""
Net worth (patrimonio): what the user owns minus what they owe, per currency.

    total_activos - total_pasivos = patrimonio_neto

Part of it is computed from data the app already tracks, part is recorded by hand:

- Assets: the money available in the month (monthly balance minus money set aside
  for goals), the money saved in open goals, and manual assets (car, house, investments).
- Liabilities: unpaid loans, unpaid bills due up to the end of the month, and manual
  liabilities (credit card balance, other debts).

Currencies are never converted: each one has its own net worth, like the monthly balance.
"""
from decimal import Decimal
from typing import List, Optional
from uuid import UUID

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.db_models import ObjetivoAhorro, PagoPendiente, PatrimonioItem, Prestamo
from app.repositories.balance_inicial_repository import BalanceInicialRepository
from app.repositories.movimientos_mensuales import DEFAULT_CURRENCY, month_range
from app.repositories.reporte_mensual_repository import PAID_STATE, ReporteMensualRepository

# Same states that keep goal money set aside in the monthly balance.
OPEN_GOAL_STATES = ("pendiente", "en_progreso")

CATEGORIAS = {
    "activo": ("efectivo", "banco", "inversion", "inmueble", "vehiculo", "otro"),
    "pasivo": ("tarjeta", "prestamo", "deuda", "otro"),
}


def _upper_currency(column):
    return func.upper(func.coalesce(column, DEFAULT_CURRENCY))


def _line(origen: str, nombre: str, categoria: str, monto, id_=None, notas=None) -> dict:
    return {
        "origen": origen,
        "id": str(id_) if id_ else None,
        "nombre": nombre,
        "categoria": categoria,
        "monto": float(monto),
        "notas": notas,
    }


class PatrimonioRepository:
    def __init__(self, db: Session):
        self.db = db

    # ------------------------------------------------------------------
    # Manual items
    # ------------------------------------------------------------------
    def _query_items(self, usuario_id: UUID):
        return self.db.query(PatrimonioItem).filter(PatrimonioItem.usuario_id == usuario_id)

    def list_items(self, usuario_id: UUID) -> List[dict]:
        items = self._query_items(usuario_id).order_by(
            PatrimonioItem.tipo, PatrimonioItem.moneda, PatrimonioItem.nombre
        )
        return [item.to_dict() for item in items]

    def get_item(self, usuario_id: UUID, item_id: UUID) -> Optional[PatrimonioItem]:
        return self._query_items(usuario_id).filter(PatrimonioItem.id == item_id).first()

    def create_item(self, usuario_id: UUID, data: dict) -> dict:
        item = PatrimonioItem(usuario_id=usuario_id, **data)
        self.db.add(item)
        self.db.commit()
        self.db.refresh(item)
        return item.to_dict()

    def update_item(self, item: PatrimonioItem, changes: dict) -> dict:
        for field, value in changes.items():
            setattr(item, field, value)
        self.db.commit()
        self.db.refresh(item)
        return item.to_dict()

    def delete_item(self, item: PatrimonioItem) -> None:
        self.db.delete(item)
        self.db.commit()

    # ------------------------------------------------------------------
    # Summary
    # ------------------------------------------------------------------
    def resumen(self, usuario_id: UUID, mes: str) -> dict:
        _, fin_de_mes = month_range(mes)
        items = self._query_items(usuario_id).order_by(PatrimonioItem.nombre).all()
        objetivos = self._ahorro_en_objetivos(usuario_id)
        prestamos = self._prestamos_pendientes(usuario_id)
        vencimientos = self._vencimientos_impagos(usuario_id, fin_de_mes)

        monedas = set(ReporteMensualRepository(self.db).monedas_del_mes(usuario_id, mes))
        monedas |= {item.moneda.upper() for item in items}
        monedas |= set(objetivos)
        monedas |= {p.moneda.upper() for p in prestamos}
        monedas |= {_moneda(v.moneda) for v in vencimientos}
        monedas = sorted(monedas or {DEFAULT_CURRENCY})

        balance = BalanceInicialRepository(self.db)
        resultado = []
        for moneda in monedas:
            activos, pasivos = [], []

            disponible = balance.calcular_balance_neto(usuario_id, mes, moneda)["balance_disponible"]
            if disponible:
                activos.append(_line("saldo", "Dinero disponible", "efectivo", disponible))
            if objetivos.get(moneda):
                activos.append(_line("objetivos", "Ahorro en objetivos", "ahorro", objetivos[moneda]))

            pasivos += [
                _line("prestamo", p.nombre_fuente, "prestamo", p.monto_a_devolver, p.id)
                for p in prestamos if p.moneda.upper() == moneda
            ]
            pasivos += [
                _line("vencimiento", v.nombre or "Sin nombre", "cuenta_a_pagar", v.monto or 0, v.id)
                for v in vencimientos if _moneda(v.moneda) == moneda
            ]

            for item in items:
                if item.moneda.upper() != moneda:
                    continue
                line = _line("manual", item.nombre, item.categoria, item.monto, item.id, item.notas)
                (activos if item.tipo == "activo" else pasivos).append(line)

            total_activos = sum(Decimal(str(a["monto"])) for a in activos)
            total_pasivos = sum(Decimal(str(p["monto"])) for p in pasivos)
            resultado.append({
                "moneda": moneda,
                "activos": activos,
                "pasivos": pasivos,
                "total_activos": float(total_activos),
                "total_pasivos": float(total_pasivos),
                "patrimonio_neto": float(total_activos - total_pasivos),
            })

        return {"mes": mes, "monedas": resultado}

    def _ahorro_en_objetivos(self, usuario_id: UUID) -> dict:
        rows = (
            self.db.query(_upper_currency(ObjetivoAhorro.moneda), func.sum(ObjetivoAhorro.monto_actual))
            .filter(
                ObjetivoAhorro.usuario_id == usuario_id,
                ObjetivoAhorro.estado.in_(OPEN_GOAL_STATES),
            )
            .group_by(_upper_currency(ObjetivoAhorro.moneda))
            .all()
        )
        return {moneda: Decimal(total) for moneda, total in rows if total}

    def _prestamos_pendientes(self, usuario_id: UUID) -> List[Prestamo]:
        return (
            self.db.query(Prestamo)
            .filter(Prestamo.usuario_id == usuario_id, Prestamo.estado != PAID_STATE)
            .order_by(Prestamo.fecha_vencimiento, Prestamo.nombre_fuente)
            .all()
        )

    def _vencimientos_impagos(self, usuario_id: UUID, hasta) -> List[PagoPendiente]:
        """Bills already due by the end of the month and not paid yet: money owed today.

        Bills due later are future expenses, not debts yet.
        """
        return (
            self.db.query(PagoPendiente)
            .filter(
                PagoPendiente.usuario_id == usuario_id,
                func.coalesce(PagoPendiente.estado, "pendiente") != PAID_STATE,
                PagoPendiente.fechavencimiento <= hasta,
            )
            .order_by(PagoPendiente.fechavencimiento, PagoPendiente.nombre)
            .all()
        )


def _moneda(value: Optional[str]) -> str:
    return (value or DEFAULT_CURRENCY).upper()
