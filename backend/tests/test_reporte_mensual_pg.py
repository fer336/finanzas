"""Monthly balance report tests against a real PostgreSQL database.

Set TEST_DATABASE_URL (e.g. postgresql+psycopg2://postgres:test@127.0.0.1:55471/finanzas_test)
to run them; they are skipped otherwise. Every test runs inside a transaction that is
rolled back, so the database stays empty between tests.
"""
import os
import sys
from datetime import date
from decimal import Decimal
from pathlib import Path
from uuid import uuid4

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(not TEST_DATABASE_URL, reason="TEST_DATABASE_URL not set")

from app.models.db_models import (  # noqa: E402
    BalanceInicial,
    Categoria,
    CierreMensual,
    MetodoPago,
    PagoPendiente,
    Transaccion,
    Usuario,
)
from app.repositories.balance_inicial_repository import BalanceInicialRepository  # noqa: E402
from app.repositories.reporte_mensual_repository import ReporteMensualRepository  # noqa: E402


def add_tx(db, usuario, tipo, monto, fecha, moneda="ARS", monto_ars=None, categoria=None, metodo=None,
           descripcion=None, tasa_cambio=None):
    signed = Decimal(str(monto)) if tipo == "ingreso" else -Decimal(str(monto))
    tx = Transaccion(
        id=uuid4(),
        usuario_id=usuario.id,
        tipo=tipo,
        monto=signed,
        moneda=moneda,
        monto_ars=Decimal(str(monto_ars)) if monto_ars is not None else signed,
        fecha_transaccion=fecha,
        categoria_id=categoria.id if categoria else None,
        metodo_pago_id=metodo.id if metodo else None,
        descripcion=descripcion,
        tasa_cambio=Decimal(str(tasa_cambio)) if tasa_cambio is not None else Decimal("1"),
    )
    db.add(tx)
    db.flush()
    return tx


def add_opening(db, usuario, mes, monto, moneda="ARS"):
    bal = BalanceInicial(id=uuid4(), usuario_id=usuario.id, mes=mes, moneda=moneda, monto=Decimal(str(monto)))
    db.add(bal)
    db.flush()
    return bal


# ---------------------------------------------------------------------------
# S2: calcular_balance_neto only counts movements of the requested currency
# ---------------------------------------------------------------------------

def test_balance_neto_excludes_other_currencies(db, usuario):
    add_opening(db, usuario, "2026-11", 1000, "USD")
    add_tx(db, usuario, "ingreso", 200, date(2026, 11, 5), moneda="USD", monto_ars=240000)
    add_tx(db, usuario, "gasto", 50000, date(2026, 11, 6), moneda="ARS")

    result = BalanceInicialRepository(db).calcular_balance_neto(usuario.id, "2026-11", "USD")

    assert result["ingresos"] == 200.0
    assert result["gastos"] == 0.0
    assert result["balance_neto"] == 1200.0


def test_balance_neto_ars_only_data_unchanged(db, usuario):
    add_opening(db, usuario, "2026-11", 10000)
    add_tx(db, usuario, "ingreso", 5000, date(2026, 11, 1))
    add_tx(db, usuario, "gasto", 3000, date(2026, 11, 30))
    add_tx(db, usuario, "gasto", 999, date(2026, 12, 1))  # next month, excluded

    result = BalanceInicialRepository(db).calcular_balance_neto(usuario.id, "2026-11", "ARS")

    assert result["saldo_inicial"] == 10000.0
    assert result["ingresos"] == 5000.0
    assert result["gastos"] == 3000.0
    assert result["balance_neto"] == 12000.0


# ---------------------------------------------------------------------------
# S1 / S7: monthly summary per currency
# ---------------------------------------------------------------------------

def test_resumen_equation_and_month_boundaries(db, usuario):
    add_opening(db, usuario, "2026-11", 10000)
    add_tx(db, usuario, "gasto", 100, date(2026, 10, 31))  # before anchor, ignored
    add_tx(db, usuario, "ingreso", 5000, date(2026, 11, 1))
    add_tx(db, usuario, "gasto", 3000, date(2026, 11, 30))
    add_tx(db, usuario, "gasto", 999, date(2026, 12, 1))

    r = ReporteMensualRepository(db).calcular_resumen_mensual(usuario.id, "2026-11", "ARS")

    assert r["saldo_inicial"] == Decimal("10000")
    assert r["total_ingresos"] == Decimal("5000")
    assert r["total_gastos"] == Decimal("3000")
    assert r["saldo_final"] == Decimal("12000")
    assert r["cantidad_movimientos"] == 2


def test_month_does_not_carry_what_was_left_from_previous_months(db, usuario):
    add_opening(db, usuario, "2026-10", 1000)
    add_tx(db, usuario, "ingreso", 500, date(2026, 10, 10))
    add_tx(db, usuario, "gasto", 200, date(2026, 10, 20))
    add_tx(db, usuario, "gasto", 100, date(2026, 11, 3))

    r = ReporteMensualRepository(db).calcular_resumen_mensual(usuario.id, "2026-11", "ARS")

    assert r["saldo_inicial"] == Decimal("0")
    assert r["saldo_final"] == Decimal("-100")
    neto = BalanceInicialRepository(db).calcular_balance_neto(usuario.id, "2026-11", "ARS")
    assert (neto["saldo_inicial"], neto["ingresos"], neto["gastos"]) == (0.0, 0.0, 100.0)
    assert neto["balance_neto"] == -100.0


def test_month_starts_from_its_own_opening_balance(db, usuario):
    add_opening(db, usuario, "2026-10", 1000)
    add_tx(db, usuario, "ingreso", 500, date(2026, 10, 10))
    add_opening(db, usuario, "2026-11", 250)
    add_tx(db, usuario, "gasto", 100, date(2026, 11, 3))

    r = ReporteMensualRepository(db).calcular_resumen_mensual(usuario.id, "2026-11", "ARS")
    neto = BalanceInicialRepository(db).calcular_balance_neto(usuario.id, "2026-11", "ARS")

    assert (r["saldo_inicial"], r["saldo_final"]) == (Decimal("250"), Decimal("150"))
    assert neto["balance_neto"] == 150.0


def test_resumen_uses_original_amount_and_ignores_other_currency(db, usuario):
    add_tx(db, usuario, "ingreso", 300, date(2026, 11, 2), moneda="USD", monto_ars=360000)
    add_tx(db, usuario, "gasto", 7000, date(2026, 11, 2), moneda="ARS")

    r = ReporteMensualRepository(db).calcular_resumen_mensual(usuario.id, "2026-11", "USD")

    assert r["saldo_inicial"] == Decimal("0")
    assert r["total_ingresos"] == Decimal("300")
    assert r["total_gastos"] == Decimal("0")
    assert r["saldo_final"] == Decimal("300")


def test_resumen_breakdowns_by_category_and_payment_method(db, usuario):
    comida = Categoria(id=uuid4(), nombre="Comida", tipo="gasto", color="#e9444f", usuario_id=usuario.id)
    sueldo = Categoria(id=uuid4(), nombre="Sueldo", tipo="ingreso", color="#4e913f", usuario_id=usuario.id)
    efectivo = MetodoPago(id=uuid4(), nombre="Efectivo", color="#957fb8", usuario_id=usuario.id)
    db.add_all([comida, sueldo, efectivo])
    db.flush()
    sueldo_tx = add_tx(db, usuario, "ingreso", 1000, date(2026, 11, 1), categoria=sueldo)
    super_tx = add_tx(db, usuario, "gasto", 300, date(2026, 11, 2), categoria=comida, metodo=efectivo,
                      descripcion="Supermercado")
    otro_tx = add_tx(db, usuario, "gasto", 100, date(2026, 11, 3))

    r = ReporteMensualRepository(db).calcular_resumen_mensual(usuario.id, "2026-11", "ARS")

    assert r["ingresos_por_categoria"] == [
        {"id": str(sueldo.id), "nombre": "Sueldo", "color": "#4e913f", "total": Decimal("1000"), "porcentaje": 100.0,
         "movimientos": [{"id": str(sueldo_tx.id), "fecha": "2026-11-01", "descripcion": "Sin descripción",
                          "monto": Decimal("1000"), "convertido_de": None}]},
    ]
    assert r["gastos_por_categoria"] == [
        {"id": str(comida.id), "nombre": "Comida", "color": "#e9444f", "total": Decimal("300"), "porcentaje": 75.0,
         "movimientos": [{"id": str(super_tx.id), "fecha": "2026-11-02", "descripcion": "Supermercado",
                          "monto": Decimal("300"), "convertido_de": None}]},
        {"id": None, "nombre": "Sin categoría", "color": None, "total": Decimal("100"), "porcentaje": 25.0,
         "movimientos": [{"id": str(otro_tx.id), "fecha": "2026-11-03", "descripcion": "Sin descripción",
                          "monto": Decimal("100"), "convertido_de": None}]},
    ]
    assert r["gastos_por_metodo_pago"] == [
        {"id": str(efectivo.id), "nombre": "Efectivo", "color": "#957fb8", "total": Decimal("300"), "porcentaje": 75.0},
        {"id": None, "nombre": "Sin método", "color": None, "total": Decimal("100"), "porcentaje": 25.0},
    ]


def test_resumen_lists_due_payments_of_the_month_in_currency(db, usuario):
    db.add_all([
        PagoPendiente(id=uuid4(), usuario_id=usuario.id, nombre="Luz", monto=Decimal("800"), moneda="ARS",
                      fechavencimiento=date(2026, 11, 10), estado="pagado", fechapago=date(2026, 11, 9)),
        PagoPendiente(id=uuid4(), usuario_id=usuario.id, nombre="Gas", monto=Decimal("500"), moneda="ARS",
                      fechavencimiento=date(2026, 11, 20), estado="pendiente"),
        PagoPendiente(id=uuid4(), usuario_id=usuario.id, nombre="Hosting", monto=Decimal("10"), moneda="USD",
                      fechavencimiento=date(2026, 11, 20), estado="pendiente"),
        PagoPendiente(id=uuid4(), usuario_id=usuario.id, nombre="Agua", monto=Decimal("300"), moneda="ARS",
                      fechavencimiento=date(2026, 12, 1), estado="pendiente"),
    ])
    db.flush()

    r = ReporteMensualRepository(db).calcular_resumen_mensual(usuario.id, "2026-11", "ARS")

    assert [(v["nombre"], v["estado"]) for v in r["vencimientos"]] == [("Luz", "pagado"), ("Gas", "pendiente")]
    assert r["total_vencimientos_pendientes"] == Decimal("500")


def test_resumen_empty_month(db, usuario):
    r = ReporteMensualRepository(db).calcular_resumen_mensual(usuario.id, "2026-11", "ARS")

    assert r["saldo_inicial"] == Decimal("0")
    assert r["saldo_final"] == Decimal("0")
    assert r["cantidad_movimientos"] == 0
    assert r["gastos_por_categoria"] == []
    assert r["vencimientos"] == []


def test_monedas_del_mes_lists_currencies_with_data(db, usuario):
    add_opening(db, usuario, "2026-11", 100, "EUR")
    add_tx(db, usuario, "ingreso", 1, date(2026, 11, 2), moneda="USD", monto_ars=1200)
    add_tx(db, usuario, "ingreso", 1, date(2026, 11, 2), moneda="ARS")
    add_tx(db, usuario, "ingreso", 1, date(2026, 12, 2), moneda="BRL", monto_ars=200)

    assert ReporteMensualRepository(db).monedas_del_mes(usuario.id, "2026-11") == ["ARS", "EUR", "USD"]


# ---------------------------------------------------------------------------
# Legacy rows (review advisory R3-002): NULL currency, NULL amount, lowercase code
# ---------------------------------------------------------------------------

def test_resumen_handles_legacy_rows(db, usuario):
    tx_null_moneda = add_tx(db, usuario, "ingreso", 100, date(2026, 11, 1))
    tx_null_moneda.moneda = None
    tx_null_monto = add_tx(db, usuario, "gasto", 0, date(2026, 11, 2), monto_ars=-40)
    tx_null_monto.monto = None
    add_tx(db, usuario, "ingreso", 5, date(2026, 11, 3), moneda="usd", monto_ars=6000)
    db.flush()

    ars = ReporteMensualRepository(db).calcular_resumen_mensual(usuario.id, "2026-11", "ARS")
    usd = ReporteMensualRepository(db).calcular_resumen_mensual(usuario.id, "2026-11", "USD")

    assert (ars["total_ingresos"], ars["total_gastos"]) == (Decimal("100"), Decimal("40"))
    assert usd["total_ingresos"] == Decimal("5")


# ---------------------------------------------------------------------------
# S3 / S4: monthly close
# ---------------------------------------------------------------------------
from app.repositories.cierre_mensual_repository import (  # noqa: E402
    CierreMensualError,
    CierreMensualRepository,
    MesCerradoError,
)
from app.repositories.transaccion_repository import TransaccionRepository  # noqa: E402

HOY = date(2026, 12, 18)


def test_close_freezes_snapshot_without_carrying_into_next_month(db, usuario):
    add_opening(db, usuario, "2026-11", 1000)
    add_tx(db, usuario, "ingreso", 500, date(2026, 11, 5))
    add_tx(db, usuario, "gasto", 200, date(2026, 11, 6))
    cierres = CierreMensualRepository(db)

    cierres.cerrar(usuario.id, "2026-11", hoy=HOY)

    snap = cierres.get_snapshot(usuario.id, "2026-11", "ARS")
    assert snap["saldo_final"] == Decimal("1300")
    assert cierres.esta_cerrado(usuario.id, "2026-11")
    dic = ReporteMensualRepository(db).calcular_resumen_mensual(usuario.id, "2026-12", "ARS")
    assert dic["saldo_inicial"] == Decimal("0")
    neto = BalanceInicialRepository(db).calcular_balance_neto(usuario.id, "2026-12", "ARS")
    assert neto["balance_neto"] == 0.0


def test_next_month_keeps_its_own_opening_after_a_close(db, usuario):
    add_opening(db, usuario, "2026-10", 100)
    add_tx(db, usuario, "gasto", 300, date(2026, 10, 5))
    add_opening(db, usuario, "2026-11", 999)
    CierreMensualRepository(db).cerrar(usuario.id, "2026-10", hoy=HOY)

    r = ReporteMensualRepository(db).calcular_resumen_mensual(usuario.id, "2026-11", "ARS")

    assert r["saldo_inicial"] == Decimal("999")


def test_old_snapshot_with_carried_balance_is_read_as_a_monthly_balance(db, usuario):
    add_tx(db, usuario, "ingreso", 50, date(2026, 10, 5))
    cierres = CierreMensualRepository(db)
    cierres.cerrar(usuario.id, "2026-10", hoy=HOY)
    row = db.query(CierreMensual).filter(CierreMensual.usuario_id == usuario.id).one()
    row.saldo_inicial, row.saldo_final = Decimal("700"), Decimal("750")  # stored by the old carry-over rule
    db.flush()

    snap = cierres.get_snapshot(usuario.id, "2026-10", "ARS")

    assert (snap["saldo_inicial"], snap["total_ingresos"], snap["saldo_final"]) == (
        Decimal("0"), Decimal("50"), Decimal("50"))
    assert (Decimal(row.saldo_inicial), Decimal(row.saldo_final)) == (Decimal("700"), Decimal("750"))


def test_close_snapshot_has_one_row_per_currency(db, usuario):
    add_tx(db, usuario, "ingreso", 10, date(2026, 11, 1), moneda="USD", monto_ars=12000)
    add_tx(db, usuario, "ingreso", 10, date(2026, 11, 1))

    snaps = CierreMensualRepository(db).cerrar(usuario.id, "2026-11", hoy=HOY)

    assert sorted(s["moneda"] for s in snaps) == ["ARS", "USD"]
    assert CierreMensualRepository(db).monedas_cerradas(usuario.id, "2026-11") == ["ARS", "USD"]


def test_close_rules(db, usuario):
    cierres = CierreMensualRepository(db)
    with pytest.raises(CierreMensualError, match="Solo podés cerrar meses que ya terminaron."):
        cierres.cerrar(usuario.id, "2026-12", hoy=HOY)

    cierres.cerrar(usuario.id, "2026-09", hoy=HOY)  # first close: any finished month
    with pytest.raises(CierreMensualError, match="Este mes ya está cerrado."):
        cierres.cerrar(usuario.id, "2026-09", hoy=HOY)
    with pytest.raises(CierreMensualError, match="Primero cerrá 2026-10"):
        cierres.cerrar(usuario.id, "2026-11", hoy=HOY)
    with pytest.raises(CierreMensualError, match="Ya hay un mes posterior cerrado"):
        cierres.cerrar(usuario.id, "2026-08", hoy=HOY)


def test_reopen_only_latest_closed_month(db, usuario):
    cierres = CierreMensualRepository(db)
    cierres.cerrar(usuario.id, "2026-10", hoy=HOY)
    cierres.cerrar(usuario.id, "2026-11", hoy=HOY)

    with pytest.raises(CierreMensualError, match=r"Solo podés reabrir el último mes cerrado \(2026-11\)\."):
        cierres.reabrir(usuario.id, "2026-10")
    with pytest.raises(CierreMensualError, match="Este mes no está cerrado."):
        cierres.reabrir(usuario.id, "2026-09")

    cierres.reabrir(usuario.id, "2026-11")
    assert cierres.meses_cerrados(usuario.id) == ["2026-10"]


def test_movements_in_closed_month_are_blocked(db, usuario):
    tx = add_tx(db, usuario, "gasto", 100, date(2026, 11, 10))
    open_tx = add_tx(db, usuario, "gasto", 50, date(2026, 12, 2))
    CierreMensualRepository(db).cerrar(usuario.id, "2026-11", hoy=HOY)
    repo = TransaccionRepository(db)
    msg = "Este mes está cerrado. Reabrilo para modificar movimientos."

    with pytest.raises(MesCerradoError, match=msg):
        repo.create({"usuario_id": usuario.id, "tipo": "gasto", "monto": -1, "monto_ars": -1,
                     "moneda": "ARS", "fecha_transaccion": date(2026, 11, 30)})
    with pytest.raises(MesCerradoError, match=msg):
        repo.update(tx.id, {"descripcion": "edit"})
    with pytest.raises(MesCerradoError, match=msg):
        repo.update(open_tx.id, {"fecha_transaccion": "2026-11-15"})
    with pytest.raises(MesCerradoError, match=msg):
        repo.delete(tx.id)

    # open month keeps working
    assert repo.update(open_tx.id, {"descripcion": "ok"})["descripcion"] == "ok"


def test_opening_balance_of_closed_month_is_locked_but_next_month_is_editable(db, usuario):
    from app.schemas.balance_inicial import BalanceInicialCreate

    CierreMensualRepository(db).cerrar(usuario.id, "2026-10", hoy=HOY)
    repo = BalanceInicialRepository(db)

    with pytest.raises(MesCerradoError, match="depende de un mes cerrado"):
        repo.upsert(usuario.id, BalanceInicialCreate(mes="2026-10", moneda="ARS", monto=5))
    assert repo.upsert(usuario.id, BalanceInicialCreate(mes="2026-11", moneda="ARS", monto=5))


def test_close_skips_currency_with_only_earlier_movements(db, usuario):
    add_tx(db, usuario, "ingreso", 100, date(2026, 9, 5), moneda="USD", monto_ars=120000)
    add_tx(db, usuario, "ingreso", 10, date(2026, 10, 5))
    add_opening(db, usuario, "2026-10", 20, "EUR")

    snaps = CierreMensualRepository(db).cerrar(usuario.id, "2026-10", hoy=HOY)

    assert sorted(s["moneda"] for s in snaps) == ["ARS", "EUR"]


def test_months_before_a_closed_month_are_locked(db, usuario):
    earlier = add_tx(db, usuario, "ingreso", 100, date(2026, 9, 5), moneda="USD", monto_ars=120000)
    add_tx(db, usuario, "ingreso", 10, date(2026, 10, 5))
    CierreMensualRepository(db).cerrar(usuario.id, "2026-10", hoy=HOY)
    repo = TransaccionRepository(db)

    with pytest.raises(MesCerradoError, match="Este mes está cerrado. Reabrilo para modificar movimientos."):
        repo.update(earlier.id, {"monto": 40})
    with pytest.raises(MesCerradoError):
        repo.create({"usuario_id": usuario.id, "tipo": "gasto", "monto": -1, "monto_ars": -1,
                     "moneda": "ARS", "fecha_transaccion": date(2025, 1, 1)})
    assert CierreMensualRepository(db).esta_cerrado(usuario.id, "2026-10")


def test_opening_balance_before_a_closed_month_is_locked(db, usuario):
    from app.schemas.balance_inicial import BalanceInicialCreate

    CierreMensualRepository(db).cerrar(usuario.id, "2026-10", hoy=HOY)

    with pytest.raises(MesCerradoError, match="depende de un mes cerrado"):
        BalanceInicialRepository(db).upsert(usuario.id, BalanceInicialCreate(mes="2026-08", moneda="ARS", monto=5))


def test_expense_categories_list_their_movements_largest_first_in_currency(db, usuario):
    comida = Categoria(id=uuid4(), nombre="Comida", tipo="gasto", color="#e9444f", usuario_id=usuario.id)
    db.add(comida)
    db.flush()
    chico = add_tx(db, usuario, "gasto", 50, date(2026, 11, 5), categoria=comida, descripcion="Kiosco")
    grande = add_tx(db, usuario, "gasto", 300, date(2026, 11, 2), categoria=comida, descripcion="Supermercado")
    add_tx(db, usuario, "gasto", 20, date(2026, 11, 4), moneda="USD", monto_ars=29000, categoria=comida,
           descripcion="Compra online")
    add_tx(db, usuario, "gasto", 70, date(2026, 10, 30), categoria=comida, descripcion="Mes anterior")

    r = ReporteMensualRepository(db).calcular_resumen_mensual(usuario.id, "2026-11", "ARS")

    assert r["gastos_por_categoria"][0]["movimientos"] == [
        {"id": str(grande.id), "fecha": "2026-11-02", "descripcion": "Supermercado", "monto": Decimal("300"),
         "convertido_de": None},
        {"id": str(chico.id), "fecha": "2026-11-05", "descripcion": "Kiosco", "monto": Decimal("50"),
         "convertido_de": None},
    ]

    usd = ReporteMensualRepository(db).calcular_resumen_mensual(usuario.id, "2026-11", "USD")
    assert [m["descripcion"] for m in usd["gastos_por_categoria"][0]["movimientos"]] == ["Compra online"]
    assert usd["gastos_por_categoria"][0]["movimientos"][0]["monto"] == Decimal("20")


def test_movements_converted_from_usd_say_so_with_their_rate(db, usuario):
    otros = Categoria(id=uuid4(), nombre="Otros ingresos", tipo="ingreso", usuario_id=usuario.id)
    db.add(otros)
    db.flush()
    convertido = add_tx(db, usuario, "ingreso", 600000, date(2026, 11, 3), categoria=otros,
                        descripcion="Venta de dólares", tasa_cambio=1500)
    add_tx(db, usuario, "ingreso", 200, date(2026, 11, 4), moneda="USD", monto_ars=290000, categoria=otros,
           descripcion="Ahorro", tasa_cambio=1450)

    ars = ReporteMensualRepository(db).calcular_resumen_mensual(usuario.id, "2026-11", "ARS")
    usd = ReporteMensualRepository(db).calcular_resumen_mensual(usuario.id, "2026-11", "USD")

    assert ars["ingresos_por_categoria"][0]["movimientos"] == [
        {"id": str(convertido.id), "fecha": "2026-11-03", "descripcion": "Venta de dólares",
         "monto": Decimal("600000"),
         "convertido_de": {"moneda": "USD", "monto": Decimal("400.00"), "tasa": Decimal("1500")}},
    ]
    # Kept in dollars: listed in USD, never as a conversion.
    assert [(m["monto"], m["convertido_de"]) for m in usd["ingresos_por_categoria"][0]["movimientos"]] == [
        (Decimal("200"), None),
    ]


# ---------------------------------------------------------------------------
# Close with the leftover carried into the next month
# ---------------------------------------------------------------------------

def test_close_with_carry_over_opens_next_month_with_the_leftover(db, usuario):
    add_opening(db, usuario, "2026-10", 1000)
    add_tx(db, usuario, "gasto", 300, date(2026, 10, 5))
    add_opening(db, usuario, "2026-10", 50, "USD")  # leftover without movements next month
    cierres = CierreMensualRepository(db)

    cierres.cerrar(usuario.id, "2026-10", hoy=HOY, acumular_saldo=True)

    reporte = ReporteMensualRepository(db)
    assert reporte.calcular_resumen_mensual(usuario.id, "2026-11", "ARS")["saldo_inicial"] == Decimal("700")
    assert reporte.monedas_del_mes(usuario.id, "2026-11") == ["ARS", "USD"]
    assert BalanceInicialRepository(db).calcular_balance_neto(usuario.id, "2026-11", "USD")["balance_neto"] == 50.0
    # Only the month right after the close receives it until that one is closed too.
    assert reporte.calcular_saldo_inicial(usuario.id, "2026-12", "ARS") == Decimal("0")

    add_tx(db, usuario, "ingreso", 100, date(2026, 11, 5))
    cierres.cerrar(usuario.id, "2026-11", hoy=HOY, acumular_saldo=True)
    assert cierres.get_snapshot(usuario.id, "2026-11", "ARS")["saldo_final"] == Decimal("800")
    assert reporte.calcular_saldo_inicial(usuario.id, "2026-12", "ARS") == Decimal("800")


def test_carry_over_ignores_negative_balances(db, usuario):
    add_tx(db, usuario, "gasto", 300, date(2026, 11, 5), moneda="USD")
    CierreMensualRepository(db).cerrar(usuario.id, "2026-11", hoy=HOY, acumular_saldo=True)

    reporte = ReporteMensualRepository(db)
    assert reporte.calcular_saldo_inicial(usuario.id, "2026-12", "USD") == Decimal("0")
    assert reporte.monedas_del_mes(usuario.id, "2026-12") == []


def test_configured_opening_balance_wins_over_the_carried_one(db, usuario):
    add_tx(db, usuario, "ingreso", 300, date(2026, 11, 5))
    add_opening(db, usuario, "2026-12", 0)
    CierreMensualRepository(db).cerrar(usuario.id, "2026-11", hoy=HOY, acumular_saldo=True)

    assert ReporteMensualRepository(db).calcular_saldo_inicial(usuario.id, "2026-12", "ARS") == Decimal("0")


def test_reopening_undoes_the_carry_over_and_closing_again_uses_the_fixed_month(db, usuario):
    add_tx(db, usuario, "ingreso", 300, date(2026, 11, 5))
    cierres = CierreMensualRepository(db)
    reporte = ReporteMensualRepository(db)
    cierres.cerrar(usuario.id, "2026-11", hoy=HOY, acumular_saldo=True)

    cierres.reabrir(usuario.id, "2026-11")
    assert reporte.calcular_saldo_inicial(usuario.id, "2026-12", "ARS") == Decimal("0")

    TransaccionRepository(db).create({"usuario_id": usuario.id, "tipo": "gasto", "monto": -100, "monto_ars": -100,
                                      "moneda": "ARS", "fecha_transaccion": date(2026, 11, 30)})
    cierres.cerrar(usuario.id, "2026-11", hoy=HOY, acumular_saldo=True)
    assert reporte.calcular_saldo_inicial(usuario.id, "2026-12", "ARS") == Decimal("200")
