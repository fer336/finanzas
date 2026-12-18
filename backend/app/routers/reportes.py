"""
Monthly balance report endpoints (accountant-style, per currency).

GET  /mensual?mes=YYYY-MM            report of every currency of the month
GET  /evolucion?hasta=YYYY-MM&meses= income, expenses and closing balance per month
POST /mensual/{mes}/cerrar           close a finished month (frozen snapshot)
POST /mensual/{mes}/reabrir          reopen the latest closed month
"""
from datetime import date
from decimal import Decimal
from uuid import UUID

from fastapi import APIRouter, Depends, Path, Query
from sqlalchemy.orm import Session

from app.core.dependencies import CurrentUser
from app.database import get_db
from app.repositories.cierre_mensual_repository import CierreMensualRepository
from app.repositories.movimientos_mensuales import (
    DEFAULT_CURRENCY,
    month_range,
    next_month,
    previous_month,
    sum_income_expenses,
)
from app.repositories.reporte_mensual_repository import ReporteMensualRepository

router = APIRouter()

MES_PATTERN = r"^\d{4}-(0[1-9]|1[0-2])$"
MONEDA_PATTERN = r"^[A-Za-z]{3,10}$"


def _hoy() -> date:
    return date.today()


def _json(value):
    """Decimals become floats for the frontend; nested structures are walked."""
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, dict):
        return {k: _json(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_json(v) for v in value]
    return value


def _resumen(reporte: ReporteMensualRepository, cierres: CierreMensualRepository,
             usuario_id: UUID, mes: str, moneda: str) -> dict:
    """Snapshot for closed months, live calculation otherwise."""
    return cierres.get_snapshot(usuario_id, mes, moneda) or reporte.calcular_resumen_mensual(
        usuario_id, mes, moneda
    )


def _reporte_mensual(db: Session, usuario_id: UUID, mes: str) -> dict:
    reporte = ReporteMensualRepository(db)
    cierres = CierreMensualRepository(db)
    cerrado = cierres.esta_cerrado(usuario_id, mes)

    monedas = (
        cierres.monedas_cerradas(usuario_id, mes)
        if cerrado
        else reporte.monedas_del_mes(usuario_id, mes)
    ) or [DEFAULT_CURRENCY]

    anterior = previous_month(mes)
    items = []
    for moneda in monedas:
        actual = _resumen(reporte, cierres, usuario_id, mes, moneda)
        previo = _resumen(reporte, cierres, usuario_id, anterior, moneda)
        actual["comparacion_mes_anterior"] = {
            "mes": anterior,
            "total_ingresos": previo["total_ingresos"],
            "total_gastos": previo["total_gastos"],
            "saldo_final": previo["saldo_final"],
        }
        items.append(actual)

    cerrado_en = items[0].get("cerrado_en") if cerrado else None
    motivo_no_cerrable = cierres.motivo_no_cerrable(usuario_id, mes, _hoy())
    return _json(
        {
            "mes": mes,
            "estado": "cerrado" if cerrado else "abierto",
            "cerrado_en": cerrado_en,
            "puede_cerrar": motivo_no_cerrable is None,
            "motivo_no_cerrable": motivo_no_cerrable,
            "puede_reabrir": cierres.motivo_no_reabrible(usuario_id, mes) is None,
            "monedas": items,
        }
    )


@router.get("/mensual")
def get_reporte_mensual(
    current_user: CurrentUser,
    mes: str = Query(..., pattern=MES_PATTERN, description="Month in YYYY-MM format"),
    db: Session = Depends(get_db),
):
    return _reporte_mensual(db, current_user.id, mes)


@router.get("/evolucion")
def get_evolucion(
    current_user: CurrentUser,
    hasta: str = Query(..., pattern=MES_PATTERN, description="Last month (YYYY-MM)"),
    meses: int = Query(12, ge=1, le=24),
    moneda: str = Query(DEFAULT_CURRENCY, pattern=MONEDA_PATTERN),
    db: Session = Depends(get_db),
):
    moneda = moneda.upper()
    reporte = ReporteMensualRepository(db)
    cierres = CierreMensualRepository(db)

    inicio = hasta
    for _ in range(meses - 1):
        inicio = previous_month(inicio)

    saldo = reporte.calcular_saldo_inicial(current_user.id, inicio, moneda)
    puntos = []
    mes = inicio
    for _ in range(meses):
        snapshot = cierres.get_snapshot(current_user.id, mes, moneda)
        if snapshot:
            ingresos, gastos = snapshot["total_ingresos"], snapshot["total_gastos"]
            saldo_final = snapshot["saldo_final"]
        else:
            desde, fin = month_range(mes)
            ingresos, gastos = sum_income_expenses(db, current_user.id, moneda, desde, fin)
            saldo_final = saldo + ingresos - gastos
        puntos.append(
            {
                "mes": mes,
                "total_ingresos": ingresos,
                "total_gastos": gastos,
                "saldo_final": saldo_final,
                "estado": "cerrado" if cierres.esta_cerrado(current_user.id, mes) else "abierto",
            }
        )
        saldo = saldo_final
        mes = next_month(mes)

    return _json({"moneda": moneda, "meses": puntos})


@router.post("/mensual/{mes}/cerrar")
def cerrar_mes(
    current_user: CurrentUser,
    mes: str = Path(..., pattern=MES_PATTERN),
    db: Session = Depends(get_db),
):
    CierreMensualRepository(db).cerrar(current_user.id, mes, hoy=_hoy())
    return _reporte_mensual(db, current_user.id, mes)


@router.post("/mensual/{mes}/reabrir")
def reabrir_mes(
    current_user: CurrentUser,
    mes: str = Path(..., pattern=MES_PATTERN),
    db: Session = Depends(get_db),
):
    CierreMensualRepository(db).reabrir(current_user.id, mes)
    return _reporte_mensual(db, current_user.id, mes)
