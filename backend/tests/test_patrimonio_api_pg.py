"""HTTP contract of /api/v1/patrimonio (net worth summary and manual assets/liabilities).

Requires TEST_DATABASE_URL (see conftest.py); skipped otherwise.
"""
from datetime import date
from itertools import count
from decimal import Decimal
from types import SimpleNamespace
from uuid import uuid4

import pytest

from app.models.db_models import (
    BalanceInicial,
    ObjetivoAhorro,
    PagoPendiente,
    Prestamo,
    Transaccion,
    Usuario,
)

HOY = date(2026, 12, 18)
_CLIENT_IPS = count(1)


@pytest.fixture
def client(db, usuario, monkeypatch):
    from fastapi.testclient import TestClient

    import app.routers.patrimonio as patrimonio_router
    from app.core.dependencies import get_current_user
    from app.database import get_db
    from main import app

    monkeypatch.setattr(patrimonio_router, "_hoy", lambda: HOY)
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(id=usuario.id, email=usuario.email)
    # The rate limiter keeps per-IP counters for the whole process: a client IP of its own
    # keeps these requests from exhausting the burst budget of other test modules.
    headers = {"X-Forwarded-For": f"10.0.0.{next(_CLIENT_IPS)}"}
    with TestClient(app, raise_server_exceptions=False, headers=headers) as c:
        yield c
    app.dependency_overrides.clear()


def tx(db, usuario, tipo, monto, fecha, moneda="ARS"):
    signed = Decimal(str(monto)) if tipo == "ingreso" else -Decimal(str(monto))
    db.add(Transaccion(id=uuid4(), usuario_id=usuario.id, tipo=tipo, monto=signed, moneda=moneda,
                       monto_ars=signed, fecha_transaccion=fecha, tasa_cambio=Decimal("1")))
    db.flush()


def seed_automatic_sources(db, usuario):
    db.add(BalanceInicial(usuario_id=usuario.id, mes="2026-12", moneda="ARS", monto=Decimal("1000")))
    tx(db, usuario, "ingreso", 500, date(2026, 12, 5))
    tx(db, usuario, "gasto", 200, date(2026, 12, 6))
    db.add(ObjetivoAhorro(usuario_id=usuario.id, nombre="Viaje", monto_objetivo=Decimal("1000"),
                          monto_actual=Decimal("300"), moneda="ARS", estado="en_progreso",
                          fecha_inicio=date(2026, 1, 1)))
    db.add(ObjetivoAhorro(usuario_id=usuario.id, nombre="Viejo", monto_objetivo=Decimal("50"),
                          monto_actual=Decimal("50"), moneda="ARS", estado="cancelado",
                          fecha_inicio=date(2026, 1, 1)))
    db.add(Prestamo(usuario_id=usuario.id, nombre_fuente="Banco", monto_prestado=Decimal("800"),
                    monto_a_devolver=Decimal("1000"), moneda="ARS", fecha_vencimiento=date(2027, 3, 1),
                    estado="pendiente"))
    db.add(Prestamo(usuario_id=usuario.id, nombre_fuente="Primo", monto_prestado=Decimal("90"),
                    monto_a_devolver=Decimal("90"), moneda="ARS", fecha_vencimiento=date(2026, 6, 1),
                    estado="pagado"))
    db.add(PagoPendiente(usuario_id=usuario.id, nombre="Luz", monto=Decimal("150"), moneda="ARS",
                         fechavencimiento=date(2026, 12, 20), estado="pendiente"))
    db.add(PagoPendiente(usuario_id=usuario.id, nombre="Gas", monto=Decimal("80"), moneda="ARS",
                         fechavencimiento=date(2026, 12, 10), estado="pagado"))
    db.add(PagoPendiente(usuario_id=usuario.id, nombre="Expensas enero", monto=Decimal("999"), moneda="ARS",
                         fechavencimiento=date(2027, 1, 10), estado="pendiente"))
    db.flush()


def by_currency(body):
    return {m["moneda"]: m for m in body["monedas"]}


def test_net_worth_adds_automatic_and_manual_items_per_currency(client, db, usuario):
    seed_automatic_sources(db, usuario)
    for payload in (
        {"tipo": "activo", "nombre": "Auto", "categoria": "vehiculo", "moneda": "ARS", "monto": 5000000},
        {"tipo": "activo", "nombre": "Dólares billete", "categoria": "efectivo", "moneda": "usd", "monto": 400},
        {"tipo": "pasivo", "nombre": "Tarjeta Visa", "categoria": "tarjeta", "moneda": "ARS", "monto": 700},
    ):
        assert client.post("/api/v1/patrimonio/items", json=payload).status_code == 201

    r = client.get("/api/v1/patrimonio", params={"mes": "2026-12"})

    assert r.status_code == 200
    body = r.json()
    assert body["mes"] == "2026-12"
    monedas = by_currency(body)
    assert list(monedas) == ["ARS", "USD"]

    ars = monedas["ARS"]
    activos = {(a["origen"], a["nombre"]): a["monto"] for a in ars["activos"]}
    assert activos == {
        ("saldo", "Dinero disponible"): 1300.0,
        ("objetivos", "Ahorro en objetivos"): 300.0,
        ("manual", "Auto"): 5000000.0,
    }
    pasivos = {(p["origen"], p["nombre"]): p["monto"] for p in ars["pasivos"]}
    assert pasivos == {
        ("prestamo", "Banco"): 1000.0,
        ("vencimiento", "Luz"): 150.0,
        ("manual", "Tarjeta Visa"): 700.0,
    }
    assert ars["total_activos"] == 5001600.0
    assert ars["total_pasivos"] == 1850.0
    assert ars["patrimonio_neto"] == 4999750.0

    usd = monedas["USD"]
    assert [(a["origen"], a["nombre"], a["monto"]) for a in usd["activos"]] == [("manual", "Dólares billete", 400.0)]
    assert usd["pasivos"] == []
    assert usd["patrimonio_neto"] == 400.0


def test_net_worth_defaults_to_current_month_and_validates_it(client):
    r = client.get("/api/v1/patrimonio")
    assert r.status_code == 200
    assert r.json()["mes"] == "2026-12"
    assert by_currency(r.json())["ARS"]["patrimonio_neto"] == 0.0
    assert client.get("/api/v1/patrimonio", params={"mes": "2026-13"}).status_code == 422


def test_manual_items_can_be_listed_updated_and_deleted(client):
    created = client.post("/api/v1/patrimonio/items", json={
        "tipo": "activo", "nombre": "Plazo fijo", "categoria": "inversion", "moneda": "ARS",
        "monto": 100000, "notas": "Vence en marzo",
    })
    assert created.status_code == 201
    item = created.json()
    assert item["tipo"] == "activo" and item["moneda"] == "ARS" and item["monto"] == 100000.0
    assert item["notas"] == "Vence en marzo"

    assert [i["id"] for i in client.get("/api/v1/patrimonio/items").json()] == [item["id"]]

    updated = client.patch(f"/api/v1/patrimonio/items/{item['id']}", json={"monto": 120000, "nombre": "Plazo fijo BNA"})
    assert updated.status_code == 200
    assert updated.json()["monto"] == 120000.0
    assert updated.json()["nombre"] == "Plazo fijo BNA"
    assert updated.json()["categoria"] == "inversion"
    # The category must still match the type after an update
    assert client.patch(f"/api/v1/patrimonio/items/{item['id']}", json={"categoria": "tarjeta"}).status_code == 422

    assert client.delete(f"/api/v1/patrimonio/items/{item['id']}").status_code == 204
    assert client.get("/api/v1/patrimonio/items").json() == []
    assert client.delete(f"/api/v1/patrimonio/items/{item['id']}").status_code == 404


def test_manual_items_reject_invalid_data(client):
    base = {"tipo": "activo", "nombre": "Auto", "categoria": "vehiculo", "moneda": "ARS", "monto": 10}
    assert client.post("/api/v1/patrimonio/items", json={**base, "tipo": "otro"}).status_code == 422
    assert client.post("/api/v1/patrimonio/items", json={**base, "monto": -1}).status_code == 422
    assert client.post("/api/v1/patrimonio/items", json={**base, "nombre": "  "}).status_code == 422
    # A liability category on an asset is rejected
    assert client.post("/api/v1/patrimonio/items", json={**base, "categoria": "tarjeta"}).status_code == 422


def test_items_of_another_user_are_not_reachable(client, db):
    from app.repositories.patrimonio_repository import PatrimonioRepository

    otro = Usuario(id=uuid4(), email=f"{uuid4()}@test.local", full_name="Otro")
    db.add(otro)
    db.flush()
    ajeno = PatrimonioRepository(db).create_item(otro.id, {
        "tipo": "activo", "nombre": "Casa", "categoria": "inmueble", "moneda": "ARS", "monto": Decimal("1"),
    })

    assert client.get("/api/v1/patrimonio/items").json() == []
    assert client.patch(f"/api/v1/patrimonio/items/{ajeno['id']}", json={"monto": 2}).status_code == 404
    assert client.delete(f"/api/v1/patrimonio/items/{ajeno['id']}").status_code == 404
    assert by_currency(client.get("/api/v1/patrimonio").json())["ARS"]["activos"] == []
