from datetime import date
from decimal import Decimal
from pathlib import Path
import sys
from uuid import uuid4

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.schema import CreateTable

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.models.db_models import BalanceInicial, CambioMoneda, CierreMensual, Transaccion
from app.repositories import balance_inicial_repository as repo_module
from app.repositories.balance_inicial_repository import BalanceInicialRepository


@pytest.fixture
def session(monkeypatch):
    engine = create_engine("sqlite://")
    with engine.begin() as conn:
        # Table DDL only: the Postgres-specific indexes are irrelevant here.
        conn.execute(CreateTable(BalanceInicial.__table__))
        conn.execute(CreateTable(Transaccion.__table__))
        conn.execute(CreateTable(CierreMensual.__table__))
        conn.execute(CreateTable(CambioMoneda.__table__))
    monkeypatch.setattr(
        repo_module.ObjetivoAhorroRepository,
        "get_total_apartado_disponible",
        lambda self, usuario_id, moneda: Decimal("0"),
    )
    db = sessionmaker(bind=engine)()
    yield db
    db.close()


def _tx(usuario_id, tipo, monto, moneda, monto_ars, tasa=1):
    signo = -1 if tipo == "gasto" else 1
    return Transaccion(
        usuario_id=usuario_id,
        tipo=tipo,
        monto=signo * monto,
        moneda=moneda,
        monto_ars=signo * monto_ars,
        tasa_cambio=tasa,
        fecha_transaccion=date(2026, 12, 10),
    )


def test_usd_income_counts_only_in_usd_balance(session):
    usuario_id = uuid4()
    session.add_all([
        _tx(usuario_id, "ingreso", 1000, "ARS", 1000),
        # 200 USD kept as dollars; monto_ars holds only the ARS reference value.
        _tx(usuario_id, "ingreso", 200, "USD", 290000, tasa=1450),
    ])
    session.commit()
    repo = BalanceInicialRepository(session)

    ars = repo.calcular_balance_neto(usuario_id, "2026-12", "ARS")
    usd = repo.calcular_balance_neto(usuario_id, "2026-12", "USD")

    assert ars["balance_neto"] == 1000
    assert usd["balance_neto"] == 200
    assert usd["ingresos"] == 200


def test_usd_balance_adds_initial_balance_and_subtracts_usd_expenses(session):
    usuario_id = uuid4()
    session.add(BalanceInicial(usuario_id=usuario_id, mes="2026-12", moneda="USD", monto=Decimal("50")))
    session.add_all([
        _tx(usuario_id, "ingreso", 200, "USD", 290000, tasa=1450),
        _tx(usuario_id, "gasto", 30, "USD", 43500, tasa=1450),
        _tx(usuario_id, "gasto", 500, "ARS", 500),
    ])
    session.commit()

    usd = BalanceInicialRepository(session).calcular_balance_neto(usuario_id, "2026-12", "USD")

    assert usd["balance_neto"] == 220


def test_ars_balance_keeps_transactions_without_currency(session):
    usuario_id = uuid4()
    legacy = _tx(usuario_id, "ingreso", 700, None, 700)
    session.add(legacy)
    session.commit()

    ars = BalanceInicialRepository(session).calcular_balance_neto(usuario_id, "2026-12", "ARS")

    assert ars["balance_neto"] == 700
