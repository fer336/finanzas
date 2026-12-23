"""HTTP contract of /api/v1/reportes (monthly report, evolution, close, reopen).

Requires TEST_DATABASE_URL (see conftest.py); skipped otherwise.
"""
from datetime import date
from decimal import Decimal
from types import SimpleNamespace
from uuid import uuid4

import pytest

from app.models.db_models import BalanceInicial, Categoria, Transaccion

HOY = date(2026, 12, 18)


@pytest.fixture
def client(db, usuario, monkeypatch):
    from fastapi.testclient import TestClient

    import app.routers.reportes as reportes_router
    from app.core.dependencies import get_current_user
    from app.database import get_db
    from main import app

    monkeypatch.setattr(reportes_router, "_hoy", lambda: HOY)
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(id=usuario.id, email=usuario.email)
    with TestClient(app, raise_server_exceptions=False) as c:
        yield c
    app.dependency_overrides.clear()


def tx(db, usuario, tipo, monto, fecha, moneda="ARS", categoria=None, tasa_cambio=1):
    signed = Decimal(str(monto)) if tipo == "ingreso" else -Decimal(str(monto))
    db.add(Transaccion(id=uuid4(), usuario_id=usuario.id, tipo=tipo, monto=signed, moneda=moneda,
                       monto_ars=signed, fecha_transaccion=fecha, tasa_cambio=Decimal(str(tasa_cambio)),
                       categoria_id=categoria.id if categoria else None))
    db.flush()


def test_monthly_report_per_currency_with_previous_month(client, db, usuario):
    db.add(BalanceInicial(id=uuid4(), usuario_id=usuario.id, mes="2026-10", moneda="ARS", monto=Decimal("1000")))
    tx(db, usuario, "ingreso", 500, date(2026, 10, 3))
    tx(db, usuario, "gasto", 200, date(2026, 11, 3))
    tx(db, usuario, "ingreso", 50, date(2026, 11, 4), moneda="USD")

    resp = client.get("/api/v1/reportes/mensual", params={"mes": "2026-11"})

    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["mes"] == "2026-11"
    assert body["estado"] == "abierto"
    assert body["puede_cerrar"] is True
    assert body["puede_reabrir"] is False
    assert [m["moneda"] for m in body["monedas"]] == ["ARS", "USD"]
    ars = body["monedas"][0]
    assert (ars["saldo_inicial"], ars["total_ingresos"], ars["total_gastos"], ars["saldo_final"]) == (1500.0, 0.0, 200.0, 1300.0)
    assert ars["comparacion_mes_anterior"] == {
        "mes": "2026-10", "total_ingresos": 500.0, "total_gastos": 0.0, "saldo_final": 1500.0,
        "resultado_mes": 500.0, "tasa_ahorro": 100.0,
    }
    assert (ars["resultado_mes"], ars["tasa_ahorro"]) == (-200.0, None)


def test_monthly_report_leads_with_month_result_and_compares_categories(client, db, usuario):
    comida = Categoria(id=uuid4(), nombre="Comida", tipo="gasto", usuario_id=usuario.id)
    casa = Categoria(id=uuid4(), nombre="Casa", tipo="gasto", usuario_id=usuario.id)
    sueldo = Categoria(id=uuid4(), nombre="Sueldo", tipo="ingreso", usuario_id=usuario.id)
    db.add_all([comida, casa, sueldo])
    db.flush()
    tx(db, usuario, "ingreso", 1000, date(2026, 10, 1), categoria=sueldo)
    tx(db, usuario, "gasto", 300, date(2026, 10, 5), categoria=comida)
    tx(db, usuario, "ingreso", 2000, date(2026, 11, 1), categoria=sueldo)
    tx(db, usuario, "gasto", 450, date(2026, 11, 5), categoria=comida)
    tx(db, usuario, "gasto", 50, date(2026, 11, 6), categoria=casa)

    ars = client.get("/api/v1/reportes/mensual", params={"mes": "2026-11"}).json()["monedas"][0]

    assert (ars["resultado_mes"], ars["tasa_ahorro"]) == (1500.0, 75.0)
    previo = ars["comparacion_mes_anterior"]
    assert (previo["resultado_mes"], previo["tasa_ahorro"]) == (700.0, 70.0)
    gastos = {c["nombre"]: c["total_mes_anterior"] for c in ars["gastos_por_categoria"]}
    assert gastos == {"Comida": 300.0, "Casa": 0.0}
    assert ars["ingresos_por_categoria"][0]["total_mes_anterior"] == 1000.0


def test_closed_month_keeps_month_result_and_category_comparison(client, db, usuario):
    comida = Categoria(id=uuid4(), nombre="Comida", tipo="gasto", usuario_id=usuario.id)
    db.add(comida)
    db.flush()
    tx(db, usuario, "gasto", 100, date(2026, 10, 5), categoria=comida)
    tx(db, usuario, "ingreso", 400, date(2026, 11, 1), tasa_cambio=2)
    tx(db, usuario, "gasto", 300, date(2026, 11, 5), categoria=comida)
    assert client.post("/api/v1/reportes/mensual/2026-10/cerrar").status_code == 200
    assert client.post("/api/v1/reportes/mensual/2026-11/cerrar").status_code == 200

    ars = client.get("/api/v1/reportes/mensual", params={"mes": "2026-11"}).json()["monedas"][0]

    assert (ars["resultado_mes"], ars["tasa_ahorro"]) == (100.0, 25.0)
    assert ars["comparacion_mes_anterior"]["resultado_mes"] == -100.0
    assert ars["gastos_por_categoria"][0]["total_mes_anterior"] == 100.0
    movimientos = ars["gastos_por_categoria"][0]["movimientos"]
    assert [(m["fecha"], m["monto"]) for m in movimientos] == [("2026-11-05", 300.0)]
    # A frozen month keeps conversion details as numbers.
    convertido = ars["ingresos_por_categoria"][0]["movimientos"][0]["convertido_de"]
    assert convertido == {"moneda": "USD", "monto": 200.0, "tasa": 2.0}


def test_monthly_report_empty_month_lists_default_currency(client):
    body = client.get("/api/v1/reportes/mensual", params={"mes": "2026-11"}).json()

    assert [m["moneda"] for m in body["monedas"]] == ["ARS"]
    assert body["monedas"][0]["cantidad_movimientos"] == 0


def test_monthly_report_rejects_bad_month(client):
    assert client.get("/api/v1/reportes/mensual", params={"mes": "2026-13"}).status_code == 422


def test_close_then_report_is_frozen_and_reopen(client, db, usuario):
    tx(db, usuario, "ingreso", 100, date(2026, 11, 3))

    closed = client.post("/api/v1/reportes/mensual/2026-11/cerrar")
    assert closed.status_code == 200, closed.text
    assert closed.json()["estado"] == "cerrado"
    assert closed.json()["puede_reabrir"] is True
    assert closed.json()["cerrado_en"]

    dec = client.get("/api/v1/reportes/mensual", params={"mes": "2026-12"}).json()
    assert dec["monedas"][0]["saldo_inicial"] == 100.0

    again = client.post("/api/v1/reportes/mensual/2026-11/cerrar")
    assert again.status_code == 409
    assert again.json()["detail"] == "Este mes ya está cerrado."

    reopened = client.post("/api/v1/reportes/mensual/2026-11/reabrir")
    assert reopened.status_code == 200, reopened.text
    assert reopened.json()["estado"] == "abierto"


def test_cannot_close_current_month(client):
    resp = client.post("/api/v1/reportes/mensual/2026-12/cerrar")

    assert resp.status_code == 409
    assert resp.json()["detail"] == "Solo podés cerrar meses que ya terminaron."


def test_evolution_returns_consecutive_months(client, db, usuario):
    db.add(BalanceInicial(id=uuid4(), usuario_id=usuario.id, mes="2026-09", moneda="ARS", monto=Decimal("100")))
    tx(db, usuario, "ingreso", 50, date(2026, 10, 1))
    tx(db, usuario, "gasto", 30, date(2026, 11, 1))

    resp = client.get("/api/v1/reportes/evolucion", params={"hasta": "2026-11", "meses": 3, "moneda": "ARS"})

    assert resp.status_code == 200, resp.text
    assert resp.json() == {
        "moneda": "ARS",
        "meses": [
            {"mes": "2026-09", "total_ingresos": 0.0, "total_gastos": 0.0, "saldo_final": 100.0, "resultado_mes": 0.0, "estado": "abierto"},
            {"mes": "2026-10", "total_ingresos": 50.0, "total_gastos": 0.0, "saldo_final": 150.0, "resultado_mes": 50.0, "estado": "abierto"},
            {"mes": "2026-11", "total_ingresos": 0.0, "total_gastos": 30.0, "saldo_final": 120.0, "resultado_mes": -30.0, "estado": "abierto"},
        ],
    }


def test_evolution_limits_range(client):
    assert client.get("/api/v1/reportes/evolucion", params={"hasta": "2026-11", "meses": 25}).status_code == 422
