"""
Monthly balance report (accountant-style, single entry, per currency).

    opening balance + income - expenses + net currency exchanges = closing balance
    closing balance of month N = opening balance of month N+1, only when month N was
    closed carrying its leftover over; otherwise month N+1 starts at 0
"""
from decimal import Decimal
from typing import List, Optional
from uuid import UUID

from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.models.db_models import (
    BalanceInicial,
    CambioMoneda,
    Categoria,
    MetodoPago,
    PagoPendiente,
    Transaccion,
)
from app.repositories.movimientos_mensuales import (
    DEFAULT_CURRENCY,
    amount_in_currency,
    carried_balances,
    currency_filter,
    month_range,
    net_exchanges,
    opening_balance,
    sum_income_expenses,
)

PAID_STATE = "pagado"


def _conversion(moneda: str, monto: Decimal, tasa) -> Optional[dict]:
    """USD converted to pesos when it was recorded.

    Peso movements are stored with an exchange rate of 1; the transaction form stores the
    rate the user typed when it converts dollars to pesos.
    """
    if moneda != DEFAULT_CURRENCY or tasa is None or Decimal(tasa) <= 1:
        return None
    tasa = Decimal(tasa)
    return {"moneda": "USD", "monto": (monto / tasa).quantize(Decimal("0.01")), "tasa": tasa}


def _percentages(rows: List[dict], total: Decimal) -> List[dict]:
    for row in rows:
        row["porcentaje"] = round(float(row["total"] / total * 100), 1) if total else 0.0
    return rows


class ReporteMensualRepository:
    def __init__(self, db: Session):
        self.db = db

    # ------------------------------------------------------------------
    # Opening balance
    # ------------------------------------------------------------------
    def calcular_saldo_inicial(self, usuario_id: UUID, mes: str, moneda: str) -> Decimal:
        """Opening balance of a month: the configured one, the carried leftover, or 0."""
        return opening_balance(self.db, usuario_id, mes, moneda)

    # ------------------------------------------------------------------
    # Monthly summary
    # ------------------------------------------------------------------
    def calcular_resumen_mensual(self, usuario_id: UUID, mes: str, moneda: str = DEFAULT_CURRENCY) -> dict:
        moneda = moneda.upper()
        desde, hasta = month_range(mes)
        saldo_inicial = self.calcular_saldo_inicial(usuario_id, mes, moneda)
        ingresos, gastos = sum_income_expenses(self.db, usuario_id, moneda, desde, hasta)

        cambios = net_exchanges(self.db, usuario_id, moneda, desde, hasta)

        cantidad = (
            self._month_movements(usuario_id, moneda, desde, hasta)
            .with_entities(func.count(Transaccion.id))
            .scalar()
        )
        aportes = (
            self._month_movements(usuario_id, moneda, desde, hasta)
            .filter(Transaccion.tipo == "gasto", Transaccion.objetivo_id.isnot(None))
            .with_entities(func.coalesce(func.sum(amount_in_currency()), 0))
            .scalar()
        )
        vencimientos = self._vencimientos(usuario_id, moneda, desde, hasta)

        return {
            "mes": mes,
            "moneda": moneda,
            "saldo_inicial": saldo_inicial,
            "total_ingresos": ingresos,
            "total_gastos": gastos,
            "cambios_neto": cambios,
            "cambios_moneda": self._cambios(usuario_id, moneda, desde, hasta),
            "saldo_final": saldo_inicial + ingresos - gastos + cambios,
            "cantidad_movimientos": int(cantidad or 0),
            "ingresos_por_categoria": self._con_movimientos(
                self._por_categoria(usuario_id, moneda, desde, hasta, "ingreso", ingresos),
                usuario_id, moneda, desde, hasta, "ingreso",
            ),
            "gastos_por_categoria": self._con_movimientos(
                self._por_categoria(usuario_id, moneda, desde, hasta, "gasto", gastos),
                usuario_id, moneda, desde, hasta, "gasto",
            ),
            "gastos_por_metodo_pago": self._por_metodo(usuario_id, moneda, desde, hasta, gastos),
            "aportes_objetivos": Decimal(aportes),
            "vencimientos": vencimientos,
            "total_vencimientos_pendientes": sum(
                (v["monto"] for v in vencimientos if v["estado"] != PAID_STATE), Decimal("0")
            ),
        }

    def monedas_del_mes(self, usuario_id: UUID, mes: str) -> List[str]:
        """Currencies with something in this month: a movement, an exchange or an opening balance.

        A currency only used in earlier months has nothing to report unless its leftover
        was carried into this one.
        """
        desde, hasta = month_range(mes)
        de_movimientos = (
            self.db.query(func.upper(func.coalesce(Transaccion.moneda, DEFAULT_CURRENCY)))
            .filter(
                Transaccion.usuario_id == usuario_id,
                Transaccion.fecha_transaccion >= desde,
                Transaccion.fecha_transaccion <= hasta,
            )
            .distinct()
            .all()
        )
        de_balances = (
            self.db.query(func.upper(BalanceInicial.moneda))
            .filter(BalanceInicial.usuario_id == usuario_id, BalanceInicial.mes == mes)
            .distinct()
            .all()
        )
        de_cambios = (
            self.db.query(CambioMoneda.moneda_origen, CambioMoneda.moneda_destino)
            .filter(
                CambioMoneda.usuario_id == usuario_id,
                CambioMoneda.fecha >= desde,
                CambioMoneda.fecha <= hasta,
            )
            .all()
        )
        arrastradas = carried_balances(self.db, usuario_id, mes)
        monedas = {row[0] for rows in (de_movimientos, de_balances) for row in rows}
        return sorted(monedas | {m for row in de_cambios for m in row} | set(arrastradas))

    # ------------------------------------------------------------------
    # Helpers
    # ------------------------------------------------------------------
    def _cambios(self, usuario_id: UUID, moneda: str, desde, hasta) -> List[dict]:
        """Exchanges of the month that gave or received this currency, oldest first."""
        rows = (
            self.db.query(CambioMoneda)
            .filter(
                CambioMoneda.usuario_id == usuario_id,
                or_(CambioMoneda.moneda_origen == moneda, CambioMoneda.moneda_destino == moneda),
                CambioMoneda.fecha >= desde,
                CambioMoneda.fecha <= hasta,
            )
            .order_by(CambioMoneda.fecha, CambioMoneda.creado_en)
            .all()
        )
        return [
            {
                "id": str(c.id),
                "fecha": c.fecha.isoformat(),
                "moneda_origen": c.moneda_origen,
                "monto_origen": Decimal(c.monto_origen),
                "moneda_destino": c.moneda_destino,
                "monto_destino": Decimal(c.monto_destino),
                "notas": c.notas,
            }
            for c in rows
        ]

    def _month_movements(self, usuario_id: UUID, moneda: str, desde, hasta):
        return self.db.query(Transaccion).filter(
            Transaccion.usuario_id == usuario_id,
            currency_filter(moneda),
            Transaccion.fecha_transaccion >= desde,
            Transaccion.fecha_transaccion <= hasta,
        )

    def _por_categoria(self, usuario_id, moneda, desde, hasta, tipo: str, total: Decimal) -> List[dict]:
        total_col = func.sum(amount_in_currency()).label("total")
        rows = (
            self.db.query(Categoria.id, Categoria.nombre, Categoria.color, total_col)
            .select_from(Transaccion)
            .outerjoin(Categoria, Transaccion.categoria_id == Categoria.id)
            .filter(
                Transaccion.usuario_id == usuario_id,
                currency_filter(moneda),
                Transaccion.tipo == tipo,
                Transaccion.fecha_transaccion >= desde,
                Transaccion.fecha_transaccion <= hasta,
            )
            .group_by(Categoria.id, Categoria.nombre, Categoria.color)
            .order_by(total_col.desc(), Categoria.nombre)
            .all()
        )
        return _percentages([self._row(r, "Sin categoría") for r in rows], total)

    def _con_movimientos(self, filas: List[dict], usuario_id, moneda, desde, hasta, tipo: str) -> List[dict]:
        """Attach each category's movements of the month, largest first."""
        monto = amount_in_currency()
        movimientos = (
            self._month_movements(usuario_id, moneda, desde, hasta)
            .filter(Transaccion.tipo == tipo)
            .with_entities(
                Transaccion.id,
                Transaccion.categoria_id,
                Transaccion.fecha_transaccion,
                Transaccion.descripcion,
                Transaccion.tasa_cambio,
                monto.label("monto"),
            )
            .order_by(monto.desc(), Transaccion.fecha_transaccion, Transaccion.id)
            .all()
        )
        por_categoria = {}
        for m in movimientos:
            clave = str(m.categoria_id) if m.categoria_id else None
            por_categoria.setdefault(clave, []).append({
                "id": str(m.id),
                "fecha": m.fecha_transaccion.isoformat() if m.fecha_transaccion else None,
                "descripcion": m.descripcion or "Sin descripción",
                "monto": Decimal(m.monto),
                "convertido_de": _conversion(moneda, Decimal(m.monto), m.tasa_cambio),
            })
        return [{**f, "movimientos": por_categoria.get(f["id"], [])} for f in filas]

    def _por_metodo(self, usuario_id, moneda, desde, hasta, total: Decimal) -> List[dict]:
        total_col = func.sum(amount_in_currency()).label("total")
        rows = (
            self.db.query(MetodoPago.id, MetodoPago.nombre, MetodoPago.color, total_col)
            .select_from(Transaccion)
            .outerjoin(MetodoPago, Transaccion.metodo_pago_id == MetodoPago.id)
            .filter(
                Transaccion.usuario_id == usuario_id,
                currency_filter(moneda),
                Transaccion.tipo == "gasto",
                Transaccion.fecha_transaccion >= desde,
                Transaccion.fecha_transaccion <= hasta,
            )
            .group_by(MetodoPago.id, MetodoPago.nombre, MetodoPago.color)
            .order_by(total_col.desc(), MetodoPago.nombre)
            .all()
        )
        return _percentages([self._row(r, "Sin método") for r in rows], total)

    @staticmethod
    def _row(row, fallback_name: str) -> dict:
        return {
            "id": str(row.id) if row.id else None,
            "nombre": row.nombre or fallback_name,
            "color": row.color,
            "total": Decimal(row.total),
        }

    def _vencimientos(self, usuario_id, moneda, desde, hasta) -> List[dict]:
        pagos = (
            self.db.query(PagoPendiente)
            .filter(
                PagoPendiente.usuario_id == usuario_id,
                func.upper(func.coalesce(PagoPendiente.moneda, DEFAULT_CURRENCY)) == moneda,
                PagoPendiente.fechavencimiento >= desde,
                PagoPendiente.fechavencimiento <= hasta,
            )
            .order_by(PagoPendiente.fechavencimiento, PagoPendiente.nombre)
            .all()
        )
        return [
            {
                "id": str(p.id),
                "nombre": p.nombre or "Sin nombre",
                "monto": Decimal(p.monto or 0),
                "fecha_vencimiento": p.fechavencimiento.isoformat(),
                "estado": p.estado or "pendiente",
                "fecha_pago": p.fechapago.isoformat() if p.fechapago else None,
            }
            for p in pagos
        ]

