"""HTTP behavior of closed months: writes answer 409 and leave data untouched.

Requires TEST_DATABASE_URL (see conftest.py); skipped otherwise.
"""
from datetime import date
from decimal import Decimal
from types import SimpleNamespace
from uuid import uuid4

import pytest

from app.models.db_models import AporteObjetivo, ObjetivoAhorro, Prestamo, Transaccion

MSG = "Este mes está cerrado. Reabrilo para modificar movimientos."
HOY = date(2026, 12, 18)


@pytest.fixture
def client(db, usuario):
    from fastapi.testclient import TestClient

    from app.core.dependencies import get_current_user
    from app.database import get_db
    from main import app

    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(id=usuario.id, email=usuario.email)
    with TestClient(app, raise_server_exceptions=False) as c:
        yield c
    app.dependency_overrides.clear()


def close(db, usuario, mes="2026-11"):
    from app.repositories.cierre_mensual_repository import CierreMensualRepository

    CierreMensualRepository(db).cerrar(usuario.id, mes, hoy=HOY)


def tx(db, usuario, fecha, **extra):
    t = Transaccion(id=uuid4(), usuario_id=usuario.id, tipo="gasto", monto=Decimal("-10"),
                    moneda="ARS", monto_ars=Decimal("-10"), fecha_transaccion=fecha, **extra)
    db.add(t)
    db.flush()
    return t


def count_tx(db, usuario):
    return db.query(Transaccion).filter(Transaccion.usuario_id == usuario.id).count()


def assert_409(resp):
    assert resp.status_code == 409, resp.text
    assert resp.json()["detail"] == MSG


def test_create_movement_in_closed_month_returns_409(client, db, usuario):
    close(db, usuario)

    resp = client.post("/api/v1/transacciones/", json={
        "tipo": "gasto", "monto": -50, "moneda": "ARS", "fecha_transaccion": "2026-11-20",
    })

    assert_409(resp)
    assert count_tx(db, usuario) == 0


def test_create_movement_in_open_month_still_works(client, db, usuario):
    close(db, usuario)

    resp = client.post("/api/v1/transacciones/", json={
        "tipo": "gasto", "monto": -50, "moneda": "ARS", "fecha_transaccion": "2026-12-02",
    })

    assert resp.status_code == 200, resp.text
    assert count_tx(db, usuario) == 1


def test_edit_and_delete_in_closed_month_return_409(client, db, usuario):
    t = tx(db, usuario, date(2026, 11, 5))
    close(db, usuario)

    assert_409(client.patch(f"/api/v1/transacciones/{t.id}", json={"descripcion": "x"}))
    assert_409(client.delete(f"/api/v1/transacciones/{t.id}"))
    db.refresh(t)
    assert t.descripcion is None


def test_delete_in_closed_month_keeps_goal_contribution(client, db, usuario):
    objetivo = ObjetivoAhorro(id=uuid4(), usuario_id=usuario.id, nombre="Viaje", monto_objetivo=Decimal("100"))
    db.add(objetivo)
    db.flush()
    t = tx(db, usuario, date(2026, 11, 5), objetivo_id=objetivo.id)
    db.add(AporteObjetivo(objetivo_id=objetivo.id, monto=Decimal("10"), moneda="ARS",
                          fecha=date(2026, 11, 5), referencia_id=t.id, tipo_referencia="transaccion"))
    db.flush()
    close(db, usuario)

    assert_409(client.delete(f"/api/v1/transacciones/{t.id}"))
    assert db.query(AporteObjetivo).filter(AporteObjetivo.referencia_id == t.id).count() == 1


def test_register_payment_in_closed_month_returns_409(client, db, usuario):
    close(db, usuario)

    resp = client.post("/api/v1/pagos/registrar", json={
        "item_id": str(uuid4()), "item_type": "pending_payment", "monto": 100,
        "fecha_pago": "2026-11-28", "metodo_pago_id": str(uuid4()), "categoria_id": str(uuid4()),
    })

    assert_409(resp)
    assert count_tx(db, usuario) == 0


def test_create_loan_in_closed_month_returns_409_without_orphan_loan(client, db, usuario):
    close(db, usuario)

    resp = client.post("/api/v1/prestamos/", json={
        "nombre_fuente": "Banco", "monto_prestado": 1000, "monto_a_devolver": 1100,
        "moneda": "ARS", "fecha_prestamo": "2026-11-03", "fecha_vencimiento": "2027-03-01",
    })

    assert_409(resp)
    assert db.query(Prestamo).filter(Prestamo.usuario_id == usuario.id).count() == 0


def test_opening_balance_of_closed_month_returns_409(client, db, usuario):
    close(db, usuario)

    resp = client.put("/api/v1/balance-inicial/", json={"mes": "2026-11", "moneda": "ARS", "monto": 5})

    assert resp.status_code == 409, resp.text
    assert resp.json()["detail"] == (
        "El saldo inicial de este mes depende de un mes cerrado. Reabrí el mes para modificarlo."
    )


# Verifier blocker B1: any date format Postgres accepts must hit the guard.
@pytest.mark.parametrize("fecha", ["2026/11/20", "20261120", "11/20/2026", " 2026-11-20"])
def test_non_iso_dates_in_closed_month_return_409(client, db, usuario, fecha):
    close(db, usuario)

    resp = client.post("/api/v1/transacciones/", json={
        "tipo": "gasto", "monto": -50, "moneda": "ARS", "fecha_transaccion": fecha,
    })

    assert_409(resp)
    assert count_tx(db, usuario) == 0


def test_register_payment_with_non_iso_date_in_closed_month_returns_409(client, db, usuario):
    close(db, usuario)

    resp = client.post("/api/v1/pagos/registrar", json={
        "item_id": str(uuid4()), "item_type": "pending_payment", "monto": 100,
        "fecha_pago": "11/28/2026", "metodo_pago_id": str(uuid4()), "categoria_id": str(uuid4()),
    })

    assert_409(resp)
    assert count_tx(db, usuario) == 0
