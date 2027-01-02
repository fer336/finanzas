"""
Monthly close (cierre de mes).

Closing a month stores a frozen snapshot per currency. While a month is closed:
- its report is served from the snapshot and no longer changes;
- movements dated inside it cannot be created, edited or deleted;
- its opening balance cannot be edited by hand.
Whoever closes the month chooses whether its leftover opens the next month (acumular_saldo)
or the next month starts at 0. Reopening the month undoes that choice.
"""
import re
from datetime import date, datetime
from decimal import Decimal
from typing import Iterable, List, Optional, Union
from uuid import UUID

from sqlalchemy import Date, cast, literal, select
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from app.models.db_models import CierreMensual
from app.repositories.movimientos_mensuales import DEFAULT_CURRENCY, opening_balance, previous_month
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


_ISO_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}")


def _to_date(db: Session, value: DateLike) -> Optional[date]:
    """Interpret a date the way PostgreSQL will store it.

    ISO strings are parsed directly; any other text is cast by the database itself
    (inside a savepoint so a bad value does not abort the transaction), so every
    format the database accepts is also seen by the closed-month guard.
    """
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    text_value = str(value).strip()
    if not text_value:
        return None
    if _ISO_DATE.match(text_value):
        try:
            return date.fromisoformat(text_value[:10])
        except ValueError:
            pass
    try:
        with db.begin_nested():
            return db.execute(select(cast(literal(text_value), Date))).scalar()
    except DBAPIError:
        return None  # the write itself will reject an invalid date


# Snapshot (de)serialization: money is stored as strings to keep exact decimals.
_MONEY_KEYS = {
    "saldo_inicial", "total_ingresos", "total_gastos", "saldo_final",
    "aportes_objetivos", "total_vencimientos_pendientes", "total", "monto", "tasa",
    "cambios_neto", "monto_origen", "monto_destino",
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

    def saldo_acumulado(self, usuario_id: UUID, mes: str) -> Optional[bool]:
        """Whether a closed month carried its leftover over; None when it is open."""
        row = (
            self.db.query(CierreMensual.acumular_saldo)
            .filter(CierreMensual.usuario_id == usuario_id, CierreMensual.mes == mes)
            .first()
        )
        return row[0] if row else None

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
    def ultimo_mes_cerrado(self, usuario_id: UUID) -> Optional[str]:
        cerrados = self.meses_cerrados(usuario_id)
        return cerrados[-1] if cerrados else None

    def assert_fechas_abiertas(self, usuario_id: UUID, fechas: Iterable[DateLike]) -> None:
        """Raise MesCerradoError if any date falls in a closed month or before one.

        Months before the latest closed month feed its opening balance, so they are
        locked too: the past of a closed month cannot change.
        """
        ultimo = self.ultimo_mes_cerrado(usuario_id)
        if ultimo is None:
            return
        for valor in fechas:
            fecha = _to_date(self.db, valor)
            if fecha is not None and fecha.strftime("%Y-%m") <= ultimo:
                raise MesCerradoError(fecha.strftime("%Y-%m"))

    def assert_saldo_inicial_editable(self, usuario_id: UUID, mes: str) -> None:
        """Opening balances of closed months (and earlier) are frozen."""
        ultimo = self.ultimo_mes_cerrado(usuario_id)
        if ultimo is not None and mes <= ultimo:
            raise MesCerradoError(mes, SALDO_INICIAL_CERRADO_MSG)

    # ------------------------------------------------------------------
    # Close / reopen
    # ------------------------------------------------------------------
    def motivo_no_cerrable(self, usuario_id: UUID, mes: str, hoy: Optional[date] = None) -> Optional[str]:
        """Why a month cannot be closed now, or None when it can."""
        hoy = hoy or date.today()
        if mes >= hoy.strftime("%Y-%m"):
            return "Solo podés cerrar meses que ya terminaron."
        cerrados = self.meses_cerrados(usuario_id)
        if mes in cerrados:
            return "Este mes ya está cerrado."
        if cerrados:
            if mes < cerrados[-1]:
                return "Ya hay un mes posterior cerrado. Reabrilo primero."
            if previous_month(mes) not in cerrados:
                return f"Primero cerrá {previous_month(mes)}: los meses se cierran en orden."
        return None

    def motivo_no_reabrible(self, usuario_id: UUID, mes: str) -> Optional[str]:
        """Why a month cannot be reopened, or None when it can."""
        cerrados = self.meses_cerrados(usuario_id)
        if mes not in cerrados:
            return "Este mes no está cerrado."
        if mes != cerrados[-1]:
            return f"Solo podés reabrir el último mes cerrado ({cerrados[-1]})."
        return None

    def cerrar(
        self, usuario_id: UUID, mes: str, hoy: Optional[date] = None, acumular_saldo: bool = False
    ) -> List[dict]:
        motivo = self.motivo_no_cerrable(usuario_id, mes, hoy)
        if motivo:
            raise CierreMensualError(motivo)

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
                    acumular_saldo=acumular_saldo,
                    cerrado_en=datetime.utcnow(),
                )
            )
            snapshots.append(resumen)
        self.db.commit()
        return snapshots

    def reabrir(self, usuario_id: UUID, mes: str) -> None:
        motivo = self.motivo_no_reabrible(usuario_id, mes)
        if motivo:
            raise CierreMensualError(motivo)
        self.db.query(CierreMensual).filter(
            CierreMensual.usuario_id == usuario_id, CierreMensual.mes == mes
        ).delete(synchronize_session=False)
        self.db.commit()

    # ------------------------------------------------------------------
    def _snapshot_to_resumen(self, row: CierreMensual) -> dict:
        """Frozen totals of a closed month, with its balance read by the monthly rule.

        Months closed before balances became monthly stored a carried-over balance;
        the stored row is left untouched and the balance is recomputed on read.
        The opening balance of a closed month is locked, so this matches newer snapshots.
        """
        resumen = _decode(row.detalle or {})
        saldo_inicial = opening_balance(self.db, row.usuario_id, row.mes, row.moneda)
        ingresos, gastos = Decimal(row.total_ingresos), Decimal(row.total_gastos)
        # Months closed before exchanges existed have none in their snapshot.
        cambios = resumen.get("cambios_neto", Decimal("0"))
        resumen.update(
            {
                "mes": row.mes,
                "moneda": row.moneda,
                "saldo_inicial": saldo_inicial,
                "total_ingresos": ingresos,
                "total_gastos": gastos,
                "cambios_neto": cambios,
                "cambios_moneda": resumen.get("cambios_moneda", []),
                "saldo_final": saldo_inicial + ingresos - gastos + cambios,
                "cerrado_en": row.cerrado_en.isoformat() if row.cerrado_en else None,
            }
        )
        return resumen

