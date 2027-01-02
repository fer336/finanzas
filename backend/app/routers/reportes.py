"""
Monthly balance report endpoints (accountant-style, per currency).

GET  /mensual?mes=YYYY-MM            report of every currency of the month: month result
                                     (income - expenses), savings rate and the previous month
GET  /evolucion?hasta=YYYY-MM&meses= income, expenses, month result and closing balance per month
GET  /analisis?mes=YYYY-MM&meses=    read-only, self-describing payload for external agents
                                     (authenticate with an API key: "Authorization: Bearer fk_live_...")
POST /mensual/{mes}/cerrar           close a finished month (frozen snapshot); optional body
                                     {"acumular_saldo": true} carries the leftover into the next month
POST /mensual/{mes}/reabrir          reopen the latest closed month
"""
from datetime import date, datetime, timezone
from decimal import Decimal
from uuid import UUID

from fastapi import APIRouter, Body, Depends, Path, Query
from sqlalchemy.orm import Session

from app.core.dependencies import CurrentUser
from app.database import get_db
from app.repositories.cierre_mensual_repository import CierreMensualRepository
from app.repositories.movimientos_mensuales import (
    DEFAULT_CURRENCY,
    month_range,
    net_exchanges,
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


def _resultado(ingresos, gastos) -> dict:
    """Month result (income - expenses) and the share of income kept, in percent."""
    resultado = Decimal(ingresos) - Decimal(gastos)
    tasa = round(float(resultado / Decimal(ingresos) * 100), 1) if ingresos else None
    return {"resultado_mes": resultado, "tasa_ahorro": tasa}


def _con_mes_anterior(filas: list, previas: list) -> list:
    """Add each category's total of the previous month (0 when it had none)."""
    totales = {(f.get("id") or f.get("nombre")): f["total"] for f in previas or []}
    return [{**f, "total_mes_anterior": totales.get(f.get("id") or f.get("nombre"), Decimal("0"))}
            for f in filas or []]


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
        actual.update(_resultado(actual["total_ingresos"], actual["total_gastos"]))
        for clave in ("ingresos_por_categoria", "gastos_por_categoria"):
            actual[clave] = _con_mes_anterior(actual.get(clave), previo.get(clave))
        actual["comparacion_mes_anterior"] = {
            "mes": anterior,
            "total_ingresos": previo["total_ingresos"],
            "total_gastos": previo["total_gastos"],
            "saldo_final": previo["saldo_final"],
            **_resultado(previo["total_ingresos"], previo["total_gastos"]),
        }
        items.append(actual)

    cerrado_en = items[0].get("cerrado_en") if cerrado else None
    motivo_no_cerrable = cierres.motivo_no_cerrable(usuario_id, mes, _hoy())
    motivo_no_reabrible = cierres.motivo_no_reabrible(usuario_id, mes)
    return _json(
        {
            "mes": mes,
            "estado": "cerrado" if cerrado else "abierto",
            "cerrado_en": cerrado_en,
            "puede_cerrar": motivo_no_cerrable is None,
            "motivo_no_cerrable": motivo_no_cerrable,
            "puede_reabrir": motivo_no_reabrible is None,
            "motivo_no_reabrible": motivo_no_reabrible,
            "saldo_acumulado": cierres.saldo_acumulado(usuario_id, mes),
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
            saldo_final = (
                reporte.calcular_saldo_inicial(current_user.id, mes, moneda)
                + ingresos
                - gastos
                + net_exchanges(db, current_user.id, moneda, desde, fin)
            )
        puntos.append(
            {
                "mes": mes,
                "total_ingresos": ingresos,
                "total_gastos": gastos,
                "saldo_final": saldo_final,
                "resultado_mes": Decimal(ingresos) - Decimal(gastos),
                "estado": "cerrado" if cierres.esta_cerrado(current_user.id, mes) else "abierto",
            }
        )
        mes = next_month(mes)

    return _json({"moneda": moneda, "meses": puntos})


ANALISIS_FORMATO = "finanzas.reporte-analisis/v1"

# Field guide shipped with every analysis payload, so an agent reads the numbers right.
ANALISIS_GUIA = {
    "descripcion": (
        "Balance mensual de finanzas personales, por moneda. Cada moneda se informa por separado: "
        "no se suman pesos con dólares. Los saldos son mensuales: lo que sobra pasa al mes siguiente solo si se eligió al cerrar el mes."
    ),
    "campos": {
        "saldo_inicial": (
            "Saldo cargado a mano para el mes en esa moneda; si no hay, el sobrante que pasó el cierre "
            "del mes anterior, o 0."
        ),
        "total_ingresos": "Suma de ingresos del mes en esa moneda.",
        "total_gastos": "Suma de gastos del mes en esa moneda, en positivo.",
        "saldo_final": "saldo_inicial + total_ingresos - total_gastos + cambios_neto.",
        "cambios_neto": (
            "Lo recibido menos lo entregado en esa moneda al cambiar plata de una moneda a otra. "
            "No es ingreso ni gasto."
        ),
        "cambios_moneda": "Detalle de esos cambios: fecha, moneda y monto entregados, moneda y monto recibidos.",
        "resultado_mes": "total_ingresos - total_gastos.",
        "tasa_ahorro": "Porcentaje de los ingresos que quedó sin gastar; null si no hubo ingresos.",
        "ingresos_por_categoria / gastos_por_categoria": (
            "Totales por categoría con su porcentaje, el total del mes anterior y cada movimiento "
            "(fecha, descripcion, monto)."
        ),
        "movimientos[].convertido_de": (
            "Presente cuando el movimiento se cargó en otra moneda y se convirtió: moneda, monto original y tasa."
        ),
        "gastos_por_metodo_pago": "Gastos agrupados por método de pago.",
        "vencimientos": "Pagos con vencimiento en el mes y su estado (pendiente o pagado).",
        "aportes_objetivos": "Dinero aportado a objetivos de ahorro; ya está incluido en total_gastos.",
        "estado": "abierto: cálculo en vivo. cerrado: foto congelada al cerrar el mes.",
        "saldo_acumulado": (
            "true: el sobrante de este mes cerrado abre el mes siguiente. false: el siguiente arranca en 0. "
            "null: el mes está abierto."
        ),
        "resumen_por_moneda": "Totales de todo el período por moneda, con los gastos por categoría acumulados.",
    },
}

# Fields that only drive the app's buttons; an agent has no use for them.
_CAMPOS_SOLO_UI = ("puede_cerrar", "motivo_no_cerrable", "puede_reabrir", "motivo_no_reabrible")


def _resumen_periodo(meses: list) -> list:
    """Totals of the whole period per currency, with expenses by category added up."""
    por_moneda: dict = {}
    for reporte_mes in meses:
        for item in reporte_mes["monedas"]:
            acc = por_moneda.setdefault(
                item["moneda"], {"total_ingresos": 0.0, "total_gastos": 0.0, "categorias": {}}
            )
            acc["total_ingresos"] += item["total_ingresos"]
            acc["total_gastos"] += item["total_gastos"]
            for cat in item.get("gastos_por_categoria") or []:
                acc["categorias"][cat["nombre"]] = acc["categorias"].get(cat["nombre"], 0.0) + cat["total"]

    resumen = []
    for moneda in sorted(por_moneda):
        acc = por_moneda[moneda]
        ingresos, gastos = round(acc["total_ingresos"], 2), round(acc["total_gastos"], 2)
        categorias = sorted(acc["categorias"].items(), key=lambda kv: kv[1], reverse=True)
        resumen.append({
            "moneda": moneda,
            "total_ingresos": ingresos,
            "total_gastos": gastos,
            "resultado": round(ingresos - gastos, 2),
            "tasa_ahorro": round((ingresos - gastos) / ingresos * 100, 1) if ingresos else None,
            "gastos_por_categoria": [
                {
                    "nombre": nombre,
                    "total": round(total, 2),
                    "porcentaje": round(total / gastos * 100, 1) if gastos else 0.0,
                }
                for nombre, total in categorias
            ],
        })
    return resumen


@router.get("/analisis")
def get_analisis(
    current_user: CurrentUser,
    mes: str = Query(..., pattern=MES_PATTERN, description="Last month of the period (YYYY-MM)"),
    meses: int = Query(1, ge=1, le=12, description="How many months up to `mes` (1-12)"),
    db: Session = Depends(get_db),
):
    """Read-only monthly balance reports for an external agent, with a field guide."""
    inicio = mes
    for _ in range(meses - 1):
        inicio = previous_month(inicio)

    periodo = []
    actual = inicio
    for _ in range(meses):
        reporte_mes = _reporte_mensual(db, current_user.id, actual)
        for campo in _CAMPOS_SOLO_UI:
            reporte_mes.pop(campo, None)
        periodo.append(reporte_mes)
        actual = next_month(actual)

    return {
        "formato": ANALISIS_FORMATO,
        "generado_en": datetime.now(timezone.utc).isoformat(),
        "periodo": {"desde": inicio, "hasta": mes, "meses": meses},
        "guia": ANALISIS_GUIA,
        "resumen_por_moneda": _resumen_periodo(periodo),
        "meses": periodo,
    }


@router.post("/mensual/{mes}/cerrar")
def cerrar_mes(
    current_user: CurrentUser,
    mes: str = Path(..., pattern=MES_PATTERN),
    acumular_saldo: bool = Body(False, embed=True, description="Carry the leftover into the next month"),
    db: Session = Depends(get_db),
):
    CierreMensualRepository(db).cerrar(current_user.id, mes, hoy=_hoy(), acumular_saldo=acumular_saldo)
    return _reporte_mensual(db, current_user.id, mes)


@router.post("/mensual/{mes}/reabrir")
def reabrir_mes(
    current_user: CurrentUser,
    mes: str = Path(..., pattern=MES_PATTERN),
    db: Session = Depends(get_db),
):
    CierreMensualRepository(db).reabrir(current_user.id, mes)
    return _reporte_mensual(db, current_user.id, mes)
