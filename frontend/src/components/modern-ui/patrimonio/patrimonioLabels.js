/**
 * Labels and options of the net worth view, shared by the summary and the item form.
 * Category ids match the backend (app/repositories/patrimonio_repository.py: CATEGORIAS).
 */

export const CATEGORIAS = {
  activo: [
    { id: 'efectivo', label: 'Efectivo' },
    { id: 'banco', label: 'Cuenta bancaria' },
    { id: 'inversion', label: 'Inversión' },
    { id: 'inmueble', label: 'Inmueble' },
    { id: 'vehiculo', label: 'Vehículo' },
    { id: 'otro', label: 'Otro bien' },
  ],
  pasivo: [
    { id: 'tarjeta', label: 'Tarjeta de crédito' },
    { id: 'prestamo', label: 'Préstamo' },
    { id: 'deuda', label: 'Deuda' },
    { id: 'otro', label: 'Otra deuda' },
  ],
};

export const MONEDAS = ['ARS', 'USD', 'EUR'];

// Where each automatic line comes from: these are computed, not recorded by hand.
const ORIGEN_LABELS = {
  saldo: 'Del balance del mes',
  objetivos: 'De tus objetivos',
  prestamo: 'Préstamo',
  vencimiento: 'Vencimiento impago',
};

const CURRENCY_NAMES = { ARS: 'pesos', USD: 'dólares', EUR: 'euros' };

export function currencyName(moneda) {
  return CURRENCY_NAMES[moneda] || moneda;
}

export function categoryLabel(tipo, categoria) {
  return CATEGORIAS[tipo]?.find((c) => c.id === categoria)?.label || 'Otro';
}

/** Small caption under a line: its origin, or its category when recorded by hand. */
export function lineSource(line, tipo) {
  if (line.origen === 'manual') return categoryLabel(tipo, line.categoria);
  return ORIGEN_LABELS[line.origen] || '';
}

/** Share of what you own that you owe, 0-100; null when you own nothing. */
export function debtShare(totalActivos, totalPasivos) {
  if (!(totalActivos > 0)) return null;
  return Math.round((totalPasivos / totalActivos) * 100);
}
