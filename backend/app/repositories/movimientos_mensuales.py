"""
Shared query helpers for per-currency movement totals.

Every balance calculation (dashboard net balance, monthly report, month close) must
sum movements the same way: only the requested currency, using the original amount,
with expenses counted as positive magnitudes.
"""
import calendar
from datetime import date, timedelta
from decimal import Decimal
from typing import Optional, Tuple
from uuid import UUID

from sqlalchemy import case, func
from sqlalchemy.orm import Session

from app.models.db_models import BalanceInicial, CierreMensual, Transaccion

DEFAULT_CURRENCY = "ARS"


def month_range(mes: str) -> Tuple[date, date]:
    """Return the first and last day of a YYYY-MM month."""
    anio, mes_num = (int(p) for p in mes.split("-"))
    return date(anio, mes_num, 1), date(anio, mes_num, calendar.monthrange(anio, mes_num)[1])


def previous_month(mes: str) -> str:
    first, _ = month_range(mes)
    return (first - timedelta(days=1)).strftime("%Y-%m")


def next_month(mes: str) -> str:
    _, last = month_range(mes)
    return (last + timedelta(days=1)).strftime("%Y-%m")


def amount_in_currency():
    """Original amount as a positive magnitude (falls back to monto_ars for legacy rows)."""
    return func.abs(func.coalesce(Transaccion.monto, Transaccion.monto_ars))


def currency_filter(moneda: str):
    """Match movements of one currency; rows without currency are treated as ARS."""
    return func.upper(func.coalesce(Transaccion.moneda, DEFAULT_CURRENCY)) == moneda.upper()


def sum_income_expenses(
    db: Session,
    usuario_id: UUID,
    moneda: str,
    desde: Optional[date],
    hasta: date,
) -> Tuple[Decimal, Decimal]:
    """Total income and expenses of one currency between two dates (both inclusive)."""
    monto = amount_in_currency()
    query = db.query(
        func.coalesce(func.sum(case((Transaccion.tipo == "ingreso", monto), else_=0)), 0),
        func.coalesce(func.sum(case((Transaccion.tipo == "gasto", monto), else_=0)), 0),
    ).filter(
        Transaccion.usuario_id == usuario_id,
        currency_filter(moneda),
        Transaccion.fecha_transaccion <= hasta,
    )
    if desde is not None:
        query = query.filter(Transaccion.fecha_transaccion >= desde)
    ingresos, gastos = query.first()
    return Decimal(ingresos), Decimal(gastos)


def resolve_anchor(db: Session, usuario_id: UUID, mes: str, moneda: str) -> Tuple[Decimal, Optional[str]]:
    """Known balance to start counting from, for a target month.

    Returns (amount, start_month): the balance at the start of ``start_month``.
    Candidates are the latest configured opening balance (BalanceInicial, mes <= target)
    and the latest closed month before the target, whose closing balance is the opening
    balance of the following month. The later starting month wins; on a tie the
    closing balance wins. Without candidates it returns (0, None): count every movement.
    """
    balance = (
        db.query(BalanceInicial)
        .filter(
            BalanceInicial.usuario_id == usuario_id,
            func.upper(BalanceInicial.moneda) == moneda.upper(),
            BalanceInicial.mes <= mes,
        )
        .order_by(BalanceInicial.mes.desc())
        .first()
    )
    cierre = (
        db.query(CierreMensual)
        .filter(
            CierreMensual.usuario_id == usuario_id,
            func.upper(CierreMensual.moneda) == moneda.upper(),
            CierreMensual.mes < mes,
        )
        .order_by(CierreMensual.mes.desc())
        .first()
    )
    if cierre is not None and (balance is None or next_month(cierre.mes) >= balance.mes):
        return Decimal(cierre.saldo_final), next_month(cierre.mes)
    if balance is not None:
        return Decimal(balance.monto), balance.mes
    return Decimal("0"), None
