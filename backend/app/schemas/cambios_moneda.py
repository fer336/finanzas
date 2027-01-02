"""Pydantic schemas for currency exchanges."""
from datetime import date
from decimal import Decimal
from typing import Optional

from pydantic import BaseModel, Field, field_validator, model_validator

MONEDA_PATTERN = r"^[A-Za-z]{3,10}$"


class CambioMonedaCreate(BaseModel):
    fecha: date
    moneda_origen: str = Field(..., pattern=MONEDA_PATTERN, description="Moneda que entregaste")
    monto_origen: Decimal = Field(..., gt=0, max_digits=15, decimal_places=2)
    moneda_destino: str = Field(..., pattern=MONEDA_PATTERN, description="Moneda que recibiste")
    monto_destino: Decimal = Field(..., gt=0, max_digits=15, decimal_places=2)
    notas: Optional[str] = Field(None, max_length=1000)

    @field_validator("moneda_origen", "moneda_destino")
    @classmethod
    def _upper(cls, value: str) -> str:
        return value.upper()

    @field_validator("notas")
    @classmethod
    def _clean_notes(cls, value: Optional[str]) -> Optional[str]:
        # PostgreSQL text cannot hold NUL characters.
        return (value or "").replace("\x00", "").strip() or None

    @model_validator(mode="after")
    def _different_currencies(self):
        if self.moneda_origen == self.moneda_destino:
            raise ValueError("Elegí dos monedas distintas")
        return self
