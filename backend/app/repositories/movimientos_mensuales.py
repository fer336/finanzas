"""
Shared query helpers for per-currency movement totals.

Every balance calculation (dashboard net balance, monthly report, month close) must
sum movements the same way: only the requested currency, using the original amount,
with expenses counted as positive magnitudes.
"""
import calendar
from datetime import date, timedelta
from decimal import Decimal
from typing import Dict, Optional, Tuple
from uuid import UUID

from sqlalchemy import case, func
from sqlalchemy.orm import Session

from app.models.db_models import BalanceInicial, CambioMoneda, CierreMensual, Transaccion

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


def net_exchanges(db: Session, usuario_id: UUID, moneda: str, desde: date, hasta: date) -> Decimal:
    """Money received minus money given in one currency through exchanges (dates inclusive)."""
    moneda = moneda.upper()
    neto = (
        db.query(
            func.coalesce(func.sum(case((CambioMoneda.moneda_destino == moneda, CambioMoneda.monto_destino), else_=0)), 0)
            - func.coalesce(func.sum(case((CambioMoneda.moneda_origen == moneda, CambioMoneda.monto_origen), else_=0)), 0)
        )
        .filter(
            CambioMoneda.usuario_id == usuario_id,
            CambioMoneda.fecha >= desde,
            CambioMoneda.fecha <= hasta,
        )
        .scalar()
    )
    return Decimal(neto)


def carried_balances(db: Session, usuario_id: UUID, mes: str) -> Dict[str, Decimal]:
    """Leftover per currency that the close of the previous month passes into this one.

    Empty unless the previous month is closed with acumular_saldo. Only money left over
    is carried: a currency that closed at zero or below starts from 0. Nothing is copied,
    so reopening the previous month undoes the carry-over.
    """
    rows = (
        db.query(CierreMensual.moneda, CierreMensual.saldo_final)
        .filter(
            CierreMensual.usuario_id == usuario_id,
            CierreMensual.mes == previous_month(mes),
            CierreMensual.acumular_saldo.is_(True),
            CierreMensual.saldo_final > 0,
        )
        .all()
    )
    return {moneda.upper(): Decimal(saldo) for moneda, saldo in rows}


def opening_balance(db: Session, usuario_id: UUID, mes: str, moneda: str) -> Decimal:
    """Opening balance of one month.

    The balance configured by hand for that exact month wins; otherwise it is the leftover
    carried by the close of the previous month, or 0.
    """
    balance = (
        db.query(BalanceInicial.monto)
        .filter(
            BalanceInicial.usuario_id == usuario_id,
            func.upper(BalanceInicial.moneda) == moneda.upper(),
            BalanceInicial.mes == mes,
        )
        .scalar()
    )
    if balance is not None:
        return Decimal(balance)
    return carried_balances(db, usuario_id, mes).get(moneda.upper(), Decimal("0"))
