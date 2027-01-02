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
    assert (ars["saldo_inicial"], ars["total_ingresos"], ars["total_gastos"], ars["saldo_final"]) == (0.0, 0.0, 200.0, -200.0)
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
    assert dec["monedas"][0]["saldo_inicial"] == 0.0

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
            {"mes": "2026-10", "total_ingresos": 50.0, "total_gastos": 0.0, "saldo_final": 50.0, "resultado_mes": 50.0, "estado": "abierto"},
            {"mes": "2026-11", "total_ingresos": 0.0, "total_gastos": 30.0, "saldo_final": -30.0, "resultado_mes": -30.0, "estado": "abierto"},
        ],
    }


def test_evolution_limits_range(client):
    assert client.get("/api/v1/reportes/evolucion", params={"hasta": "2026-11", "meses": 25}).status_code == 422


def test_analysis_endpoint_returns_self_describing_months_for_an_agent(client, db, usuario):
    comida = Categoria(id=uuid4(), nombre="Comida", tipo="gasto", usuario_id=usuario.id)
    sueldo = Categoria(id=uuid4(), nombre="Sueldo", tipo="ingreso", usuario_id=usuario.id)
    db.add_all([comida, sueldo])
    db.flush()
    tx(db, usuario, "ingreso", 1000, date(2026, 10, 1), categoria=sueldo)
    tx(db, usuario, "gasto", 300, date(2026, 10, 5), categoria=comida)
    tx(db, usuario, "ingreso", 2000, date(2026, 11, 1), categoria=sueldo)
    tx(db, usuario, "gasto", 500, date(2026, 11, 5), categoria=comida)
    tx(db, usuario, "ingreso", 40, date(2026, 11, 7), moneda="USD")

    resp = client.get("/api/v1/reportes/analisis", params={"mes": "2026-11", "meses": 2})

    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["formato"] == "finanzas.reporte-analisis/v1"
    assert body["periodo"] == {"desde": "2026-10", "hasta": "2026-11", "meses": 2}
    assert "saldo_inicial" in body["guia"]["campos"]
    assert [m["mes"] for m in body["meses"]] == ["2026-10", "2026-11"]
    nov = body["meses"][1]
    assert set(nov) == {"mes", "estado", "cerrado_en", "saldo_acumulado", "monedas"}
    ars_nov = next(m for m in nov["monedas"] if m["moneda"] == "ARS")
    assert ars_nov["gastos_por_categoria"][0]["movimientos"][0]["monto"] == 500.0

    resumen = {r["moneda"]: r for r in body["resumen_por_moneda"]}
    assert set(resumen) == {"ARS", "USD"}
    ars = resumen["ARS"]
    assert (ars["total_ingresos"], ars["total_gastos"], ars["resultado"], ars["tasa_ahorro"]) == (3000.0, 800.0, 2200.0, 73.3)
    assert ars["gastos_por_categoria"] == [{"nombre": "Comida", "total": 800.0, "porcentaje": 100.0}]
    assert resumen["USD"]["total_ingresos"] == 40.0


def test_analysis_endpoint_defaults_to_one_month_and_limits_range(client):
    one = client.get("/api/v1/reportes/analisis", params={"mes": "2026-11"})
    assert one.status_code == 200, one.text
    assert one.json()["periodo"] == {"desde": "2026-11", "hasta": "2026-11", "meses": 1}
    assert client.get("/api/v1/reportes/analisis", params={"mes": "2026-11", "meses": 13}).status_code == 422
    assert client.get("/api/v1/reportes/analisis", params={"mes": "2026-13"}).status_code == 422


def test_analysis_endpoint_accepts_an_api_key_and_rejects_anonymous_calls(db):
    from fastapi.testclient import TestClient

    from app.database import get_db
    from app.models.db_models import Usuario
    from app.repositories.api_key_repository import ApiKeyRepository
    from main import app

    # The shared fixture's @test.local address fails the User email check of real auth.
    agente = Usuario(id=uuid4(), email=f"agente-{uuid4().hex[:8]}@example.com", full_name="Agente")
    db.add(agente)
    db.flush()
    _, raw_key = ApiKeyRepository(db).create(agente.id, "agente")
    app.dependency_overrides[get_db] = lambda: db
    try:
        with TestClient(app, raise_server_exceptions=False) as c:
            ok = c.get("/api/v1/reportes/analisis", params={"mes": "2026-11"},
                       headers={"Authorization": f"Bearer {raw_key}"})
            anonymous = c.get("/api/v1/reportes/analisis", params={"mes": "2026-11"})
    finally:
        app.dependency_overrides.clear()

    assert ok.status_code == 200, ok.text
    assert anonymous.status_code == 401


@pytest.mark.parametrize("body, acumulado, saldo_siguiente", [
    ({"acumular_saldo": True}, True, 100.0),
    ({"acumular_saldo": False}, False, 0.0),
    (None, False, 0.0),
])
def test_close_chooses_whether_the_leftover_is_carried(client, db, usuario, body, acumulado, saldo_siguiente):
    tx(db, usuario, "ingreso", 100, date(2026, 11, 3))

    closed = client.post("/api/v1/reportes/mensual/2026-11/cerrar", json=body)

    assert closed.status_code == 200, closed.text
    assert closed.json()["saldo_acumulado"] is acumulado
    dec = client.get("/api/v1/reportes/mensual", params={"mes": "2026-12"}).json()
    assert dec["monedas"][0]["saldo_inicial"] == saldo_siguiente
    assert dec["saldo_acumulado"] is None

    reopened = client.post("/api/v1/reportes/mensual/2026-11/reabrir").json()
    assert reopened["saldo_acumulado"] is None
    dec = client.get("/api/v1/reportes/mensual", params={"mes": "2026-12"}).json()
    assert dec["monedas"][0]["saldo_inicial"] == 0.0


def test_closed_month_explains_why_it_cannot_be_reopened(client):
    client.post("/api/v1/reportes/mensual/2026-10/cerrar")
    client.post("/api/v1/reportes/mensual/2026-11/cerrar")

    oct_ = client.get("/api/v1/reportes/mensual", params={"mes": "2026-10"}).json()
    nov = client.get("/api/v1/reportes/mensual", params={"mes": "2026-11"}).json()

    assert (oct_["puede_reabrir"], oct_["motivo_no_reabrible"]) == (
        False, "Solo podés reabrir el último mes cerrado (2026-11).")
    assert (nov["puede_reabrir"], nov["motivo_no_reabrible"]) == (True, None)
