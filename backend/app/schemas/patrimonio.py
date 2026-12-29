"""Pydantic schemas for manually recorded net worth items."""
from decimal import Decimal
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator, model_validator

from app.repositories.patrimonio_repository import CATEGORIAS


def _clean_name(value: Optional[str]) -> Optional[str]:
    if value is None:
        return value
    value = value.strip()
    if not value:
        raise ValueError("El nombre no puede estar vacío")
    return value


def _clean_currency(value: Optional[str]) -> Optional[str]:
    return value.strip().upper() if value is not None else value


def check_categoria(tipo: str, categoria: str) -> None:
    if categoria not in CATEGORIAS[tipo]:
        opciones = ", ".join(CATEGORIAS[tipo])
        raise ValueError(f"Categoría inválida para un {tipo}. Opciones: {opciones}")


class PatrimonioItemCreate(BaseModel):
    tipo: Literal["activo", "pasivo"]
    nombre: str = Field(..., max_length=120)
    categoria: str = "otro"
    moneda: str = Field("ARS", min_length=3, max_length=10)
    monto: Decimal = Field(..., ge=0, max_digits=15, decimal_places=2)
    notas: Optional[str] = Field(None, max_length=1000)

    _nombre = field_validator("nombre")(_clean_name)
    _moneda = field_validator("moneda")(_clean_currency)

    @model_validator(mode="after")
    def _categoria_matches_tipo(self):
        check_categoria(self.tipo, self.categoria)
        return self


class PatrimonioItemUpdate(BaseModel):
    tipo: Optional[Literal["activo", "pasivo"]] = None
    nombre: Optional[str] = Field(None, max_length=120)
    categoria: Optional[str] = None
    moneda: Optional[str] = Field(None, min_length=3, max_length=10)
    monto: Optional[Decimal] = Field(None, ge=0, max_digits=15, decimal_places=2)
    notas: Optional[str] = Field(None, max_length=1000)

    _nombre = field_validator("nombre")(_clean_name)
    _moneda = field_validator("moneda")(_clean_currency)
