"""
Monthly close (cierre de mes).

Closing a month stores a frozen snapshot per currency. While a month is closed:
- its report is served from the snapshot and no longer changes;
- movements dated inside it cannot be created, edited or deleted;
- its closing balance is the opening balance of the next month
  (see movimientos_mensuales.resolve_anchor), so opening balances of the closed
  month and of the month right after it cannot be edited by hand.
"""
from datetime import date, datetime
from decimal import Decimal
from typing import Iterable, List, Optional, Union
from uuid import UUID

from sqlalchemy.orm import Session

from app.models.db_models import CierreMensual
from app.repositories.movimientos_mensuales import DEFAULT_CURRENCY, previous_month
from app.repositories.reporte_mensual_repository import ReporteMensualRepository

MES_CERRADO_MSG = "Este mes está cerrado. Reabrilo para modificar movimientos."
SALDO_INICIAL_CERRADO_MSG = (
    "El saldo inicial de este mes depende de un mes cerrado. Reabrí el mes para modificarlo."
)

DateLike = Union[date, datetime, str, None]


class MesCerradoError(Exception):
    """A write touches a closed month. Mapped to HTTP 409."""

    def __init__(self, mes: str, message: str = MES_CERRADO_MSG):
        super().__init__(message)
        self.mes = mes
        self.message = message


class CierreMensualError(Exception):
    """A close or reopen request breaks a monthly-close rule. Mapped to HTTP 409."""

    def __init__(self, message: str):
        super().__init__(message)
        self.message = message


def _to_month(value: DateLike) -> Optional[str]:
    if value is None or value == "":
        return None
    if isinstance(value, datetime):
        return value.strftime("%Y-%m")
    if isinstance(value, date):
        return value.strftime("%Y-%m")
    return str(value)[:7]


# Snapshot (de)serialization: money is stored as strings to keep exact decimals.
_MONEY_KEYS = {
    "saldo_inicial", "total_ingresos", "total_gastos", "saldo_final",
    "aportes_objetivos", "total_vencimientos_pendientes", "total", "monto",
}


def _encode(value):
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, dict):
        return {k: _encode(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_encode(v) for v in value]
    return value


def _decode(value, key: Optional[str] = None):
    if isinstance(value, dict):
        return {k: _decode(v, k) for k, v in value.items()}
    if isinstance(value, list):
        return [_decode(v) for v in value]
    if key in _MONEY_KEYS and value is not None:
        return Decimal(str(value))
    return value


class CierreMensualRepository:
    def __init__(self, db: Session):
        self.db = db

    # ------------------------------------------------------------------
    # Queries
    # ------------------------------------------------------------------
    def meses_cerrados(self, usuario_id: UUID) -> List[str]:
        rows = (
            self.db.query(CierreMensual.mes)
            .filter(CierreMensual.usuario_id == usuario_id)
            .distinct()
            .order_by(CierreMensual.mes)
            .all()
        )
        return [r[0] for r in rows]

    def esta_cerrado(self, usuario_id: UUID, mes: str) -> bool:
        return (
            self.db.query(CierreMensual.id)
            .filter(CierreMensual.usuario_id == usuario_id, CierreMensual.mes == mes)
            .first()
            is not None
        )

    def get_snapshot(self, usuario_id: UUID, mes: str, moneda: str) -> Optional[dict]:
        row = (
            self.db.query(CierreMensual)
            .filter(
                CierreMensual.usuario_id == usuario_id,
                CierreMensual.mes == mes,
                CierreMensual.moneda == moneda.upper(),
            )
            .first()
        )
        return self._snapshot_to_resumen(row) if row else None

    def monedas_cerradas(self, usuario_id: UUID, mes: str) -> List[str]:
        rows = (
            self.db.query(CierreMensual.moneda)
            .filter(CierreMensual.usuario_id == usuario_id, CierreMensual.mes == mes)
            .order_by(CierreMensual.moneda)
            .all()
        )
        return [r[0] for r in rows]

    # ------------------------------------------------------------------
    # Guards
    # ------------------------------------------------------------------
    def assert_fechas_abiertas(self, usuario_id: UUID, fechas: Iterable[DateLike]) -> None:
        """Raise MesCerradoError if any date falls inside a closed month."""
        meses = {m for m in (_to_month(f) for f in fechas) if m}
        if not meses:
            return
        cerrado = (
            self.db.query(CierreMensual.mes)
            .filter(CierreMensual.usuario_id == usuario_id, CierreMensual.mes.in_(meses))
            .order_by(CierreMensual.mes)
            .first()
        )
        if cerrado:
            raise MesCerradoError(cerrado[0])

    def assert_saldo_inicial_editable(self, usuario_id: UUID, mes: str) -> None:
        """Opening balances of a closed month, or of the month after one, are derived."""
        for candidato in (mes, previous_month(mes)):
            if self.esta_cerrado(usuario_id, candidato):
                raise MesCerradoError(candidato, SALDO_INICIAL_CERRADO_MSG)

    # ------------------------------------------------------------------
    # Close / reopen
    # ------------------------------------------------------------------
    def cerrar(self, usuario_id: UUID, mes: str, hoy: Optional[date] = None) -> List[dict]:
        hoy = hoy or date.today()
        if mes >= hoy.strftime("%Y-%m"):
            raise CierreMensualError("Solo podés cerrar meses que ya terminaron.")
        if self.esta_cerrado(usuario_id, mes):
            raise CierreMensualError("Este mes ya está cerrado.")
        cerrados = self.meses_cerrados(usuario_id)
        if cerrados:
            if mes < cerrados[-1]:
                raise CierreMensualError("Ya hay un mes posterior cerrado. Reabrilo primero.")
            if previous_month(mes) not in cerrados:
                raise CierreMensualError(
                    f"Primero cerrá {previous_month(mes)}: los meses se cierran en orden."
                )

        reporte = ReporteMensualRepository(self.db)
        monedas = reporte.monedas_del_mes(usuario_id, mes) or [DEFAULT_CURRENCY]
        snapshots = []
        for moneda in monedas:
            resumen = reporte.calcular_resumen_mensual(usuario_id, mes, moneda)
            self.db.add(
                CierreMensual(
                    usuario_id=usuario_id,
                    mes=mes,
                    moneda=moneda,
                    saldo_inicial=resumen["saldo_inicial"],
                    total_ingresos=resumen["total_ingresos"],
                    total_gastos=resumen["total_gastos"],
                    saldo_final=resumen["saldo_final"],
                    detalle=_encode(resumen),
                    cerrado_en=datetime.utcnow(),
                )
            )
            snapshots.append(resumen)
        self.db.commit()
        return snapshots

    def reabrir(self, usuario_id: UUID, mes: str) -> None:
        cerrados = self.meses_cerrados(usuario_id)
        if mes not in cerrados:
            raise CierreMensualError("Este mes no está cerrado.")
        if mes != cerrados[-1]:
            raise CierreMensualError(
                f"Solo podés reabrir el último mes cerrado ({cerrados[-1]})."
            )
        self.db.query(CierreMensual).filter(
            CierreMensual.usuario_id == usuario_id, CierreMensual.mes == mes
        ).delete(synchronize_session=False)
        self.db.commit()

    # ------------------------------------------------------------------
    @staticmethod
    def _snapshot_to_resumen(row: CierreMensual) -> dict:
        resumen = _decode(row.detalle or {})
        resumen.update(
            {
                "mes": row.mes,
                "moneda": row.moneda,
                "saldo_inicial": Decimal(row.saldo_inicial),
                "total_ingresos": Decimal(row.total_ingresos),
                "total_gastos": Decimal(row.total_gastos),
                "saldo_final": Decimal(row.saldo_final),
                "cerrado_en": row.cerrado_en.isoformat() if row.cerrado_en else None,
            }
        )
        return resumen

