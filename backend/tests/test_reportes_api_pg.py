"""HTTP contract of /api/v1/reportes (monthly report, evolution, close, reopen).

Requires TEST_DATABASE_URL (see conftest.py); skipped otherwise.
"""
from datetime import date
from decimal import Decimal
from types import SimpleNamespace
from uuid import uuid4

import pytest

from app.models.db_models import BalanceInicial, Transaccion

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


def tx(db, usuario, tipo, monto, fecha, moneda="ARS"):
    signed = Decimal(str(monto)) if tipo == "ingreso" else -Decimal(str(monto))
    db.add(Transaccion(id=uuid4(), usuario_id=usuario.id, tipo=tipo, monto=signed, moneda=moneda,
                       monto_ars=signed, fecha_transaccion=fecha))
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
    }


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
            {"mes": "2026-09", "total_ingresos": 0.0, "total_gastos": 0.0, "saldo_final": 100.0, "estado": "abierto"},
            {"mes": "2026-10", "total_ingresos": 50.0, "total_gastos": 0.0, "saldo_final": 150.0, "estado": "abierto"},
            {"mes": "2026-11", "total_ingresos": 0.0, "total_gastos": 30.0, "saldo_final": 120.0, "estado": "abierto"},
        ],
    }


def test_evolution_limits_range(client):
    assert client.get("/api/v1/reportes/evolucion", params={"hasta": "2026-11", "meses": 25}).status_code == 422
