"""HTTP contract of /api/v1/cambios-moneda and its effect on monthly balances.

An exchange moves money between two currencies: it changes both balances but is
neither income nor an expense. Requires TEST_DATABASE_URL (see conftest.py).
"""
from datetime import date
from decimal import Decimal
from itertools import count
from types import SimpleNamespace
from uuid import uuid4

import pytest

from app.models.db_models import BalanceInicial, Transaccion, Usuario

HOY = date(2027, 2, 10)
URL = "/api/v1/cambios-moneda"
_CLIENT_IPS = count(1)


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
    headers = {"X-Forwarded-For": f"10.0.1.{next(_CLIENT_IPS)}"}
    with TestClient(app, raise_server_exceptions=False, headers=headers) as c:
        yield c
    app.dependency_overrides.clear()


def saldo_inicial(db, usuario, mes, moneda, monto):
    db.add(BalanceInicial(id=uuid4(), usuario_id=usuario.id, mes=mes, moneda=moneda, monto=Decimal(monto)))
    db.flush()


def gasto(db, usuario, monto, fecha, moneda="ARS"):
    db.add(Transaccion(id=uuid4(), usuario_id=usuario.id, tipo="gasto", monto=-Decimal(monto), moneda=moneda,
                       monto_ars=-Decimal(monto), fecha_transaccion=fecha, tasa_cambio=Decimal("1")))
    db.flush()


def payload(**changes):
    return {"fecha": "2027-01-02", "moneda_origen": "USD", "monto_origen": 200,
            "moneda_destino": "ARS", "monto_destino": 340000, **changes}


def reporte(client, mes="2027-01"):
    body = client.get("/api/v1/reportes/mensual", params={"mes": mes}).json()
    return {m["moneda"]: m for m in body["monedas"]}


def neto(client, moneda, mes="2027-01"):
    return client.get("/api/v1/balance-inicial/neto", params={"mes": mes, "moneda": moneda}).json()


def test_exchange_moves_both_balances_without_income_or_expenses(client, db, usuario):
    saldo_inicial(db, usuario, "2027-01", "USD", "200")
    gasto(db, usuario, "250000", date(2027, 1, 2))

    resp = client.post(URL, json=payload(moneda_origen="usd", notas=" Casa de cambio "))

    assert resp.status_code == 201, resp.text
    creado = resp.json()
    assert (creado["moneda_origen"], creado["monto_origen"]) == ("USD", 200.0)
    assert (creado["moneda_destino"], creado["monto_destino"]) == ("ARS", 340000.0)
    assert (creado["fecha"], creado["notas"]) == ("2027-01-02", "Casa de cambio")

    usd, ars = neto(client, "USD"), neto(client, "ARS")
    assert (usd["balance_neto"], usd["gastos"], usd["cambios_neto"]) == (0.0, 0.0, -200.0)
    assert (ars["balance_neto"], ars["ingresos"], ars["gastos"]) == (90000.0, 0.0, 250000.0)

    monedas = reporte(client)
    assert (monedas["USD"]["saldo_final"], monedas["USD"]["total_gastos"], monedas["USD"]["cambios_neto"]) == (0.0, 0.0, -200.0)
    assert (monedas["ARS"]["saldo_final"], monedas["ARS"]["total_ingresos"], monedas["ARS"]["cambios_neto"]) == (90000.0, 0.0, 340000.0)
    assert monedas["ARS"]["resultado_mes"] == -250000.0
    assert [c["id"] for c in monedas["ARS"]["cambios_moneda"]] == [creado["id"]]

    evolucion = client.get("/api/v1/reportes/evolucion", params={"hasta": "2027-01", "meses": 1}).json()
    assert evolucion["meses"][0]["saldo_final"] == 90000.0


def test_month_with_only_an_exchange_reports_both_currencies(client):
    client.post(URL, json=payload())
    assert sorted(reporte(client)) == ["ARS", "USD"]


def test_closed_month_keeps_and_carries_the_exchanged_balance(client, db, usuario):
    saldo_inicial(db, usuario, "2027-01", "USD", "500")
    creado = client.post(URL, json=payload()).json()

    cierre = client.post("/api/v1/reportes/mensual/2027-01/cerrar", json={"acumular_saldo": True})
    assert cierre.status_code == 200, cierre.text

    cerrado = reporte(client)
    assert (cerrado["USD"]["saldo_final"], cerrado["ARS"]["saldo_final"]) == (300.0, 340000.0)
    assert cerrado["USD"]["cambios_moneda"][0]["monto_origen"] == 200.0
    assert (neto(client, "USD", "2027-02")["saldo_inicial"], neto(client, "ARS", "2027-02")["saldo_inicial"]) == (300.0, 340000.0)

    assert client.post(URL, json=payload()).status_code == 409
    assert client.delete(f"{URL}/{creado['id']}").status_code == 409


def test_list_filters_by_date_and_delete_undoes_the_exchange(client, db, usuario):
    enero = client.post(URL, json=payload()).json()
    febrero = client.post(URL, json=payload(fecha="2027-02-03")).json()

    assert [c["id"] for c in client.get(URL).json()] == [febrero["id"], enero["id"]]
    solo_enero = client.get(URL, params={"desde": "2027-01-01", "hasta": "2027-01-31"}).json()
    assert [c["id"] for c in solo_enero] == [enero["id"]]

    assert client.delete(f"{URL}/{enero['id']}").status_code == 204
    assert neto(client, "ARS")["balance_neto"] == 0.0
    assert client.delete(f"{URL}/{enero['id']}").status_code == 404


@pytest.mark.parametrize("changes", [
    {"moneda_destino": "usd"}, {"monto_origen": 0}, {"monto_destino": -1}, {"fecha": "no"}, {"moneda_origen": "U$"},
])
def test_rejects_invalid_exchanges(client, changes):
    assert client.post(URL, json=payload(**changes)).status_code == 422
    assert client.get(URL).json() == []


def test_notes_drop_characters_the_database_cannot_store(client):
    resp = client.post(URL, json=payload(notas="a\x00b"))
    assert (resp.status_code, resp.json()["notas"]) == (201, "ab")


def test_exchanges_are_private_to_their_user(client, db, usuario):
    from app.models.db_models import CambioMoneda

    otro = Usuario(id=uuid4(), email=f"{uuid4()}@test.local", full_name="Otro")
    db.add(otro)
    db.flush()
    ajeno = CambioMoneda(usuario_id=otro.id, fecha=date(2027, 1, 2), moneda_origen="USD", monto_origen=Decimal("1"),
                         moneda_destino="ARS", monto_destino=Decimal("1700"))
    db.add(ajeno)
    db.flush()

    assert client.get(URL).json() == []
    assert client.delete(f"{URL}/{ajeno.id}").status_code == 404
    assert neto(client, "ARS")["balance_neto"] == 0.0


def test_years_with_movements(client, db, usuario):
    gasto(db, usuario, "10", date(2024, 5, 1))
    gasto(db, usuario, "10", date(2026, 5, 1))
    gasto(db, usuario, "10", date(2026, 6, 1))

    assert client.get("/api/v1/transacciones/anios").json() == [2026, 2024]
