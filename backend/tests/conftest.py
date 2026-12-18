"""Shared fixtures for tests that need a real PostgreSQL database (TEST_DATABASE_URL)."""
import os
import sys
from pathlib import Path
from uuid import uuid4

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL")


@pytest.fixture(scope="session")
def engine():
    if not TEST_DATABASE_URL:
        pytest.skip("TEST_DATABASE_URL not set")
    from sqlalchemy import create_engine

    from app.database import Base
    import app.models.db_models  # noqa: F401  (register every table)

    eng = create_engine(TEST_DATABASE_URL)
    Base.metadata.create_all(bind=eng)
    yield eng
    eng.dispose()


@pytest.fixture
def db(engine):
    """Session bound to a transaction that is rolled back after the test."""
    from sqlalchemy.orm import sessionmaker

    connection = engine.connect()
    trans = connection.begin()
    session = sessionmaker(bind=connection, join_transaction_mode="create_savepoint")()
    yield session
    session.close()
    trans.rollback()
    connection.close()


@pytest.fixture
def usuario(db):
    from app.models.db_models import Usuario

    user = Usuario(id=uuid4(), email=f"{uuid4()}@test.local", full_name="Test")
    db.add(user)
    db.flush()
    return user
