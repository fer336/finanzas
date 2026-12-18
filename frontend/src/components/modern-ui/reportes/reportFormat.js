// Formatting helpers for the monthly balance report (screen and PDF).

const MONTH_NAMES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

export const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

export function currentMonth(today = new Date()) {
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
}

export function shiftMonth(mes, delta) {
  const [year, month] = mes.split('-').map(Number);
  const date = new Date(year, month - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/** "2026-11" → "Noviembre 2026" */
export function monthLabel(mes) {
  const [year, month] = mes.split('-').map(Number);
  const name = MONTH_NAMES[month - 1];
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${year}`;
}

/** "2026-11" → "nov" (chart axis) */
export function shortMonthLabel(mes) {
  return MONTH_NAMES[Number(mes.split('-')[1]) - 1].slice(0, 3);
}

/** Lowercase month name, for sentences: "noviembre". */
export function monthName(mes) {
  return MONTH_NAMES[Number(mes.split('-')[1]) - 1];
}

/**
 * Money with its currency code, honoring the amount-visibility toggle.
 * `formatAmount` comes from AmountVisibilityContext. `sign` adds an explicit
 * "+"/"−" (DESIGN.md: amounts carry an explicit sign).
 */
export function formatMoney(amount, moneda, formatAmount, { sign = false, decimals = 2 } = {}) {
  const value = Number(amount) || 0;
  const body = formatAmount(Math.abs(value), { currency: false, decimals });
  let prefix = value < 0 ? '−' : '';
  if (sign) prefix = value < 0 ? '−' : '+';
  return `${prefix}${moneda} ${body}`;
}

export function percentLabel(porcentaje) {
  return `${Number(porcentaje || 0).toLocaleString('es-AR', { maximumFractionDigits: 1 })}%`;
}

/**
 * Waterfall steps: opening, income, expense categories, closing.
 * Beyond `maxCategories` the smallest expense categories fold into "Otros gastos".
 */
export function waterfallSteps(resumen, { maxCategories = 5 } = {}) {
  const steps = [];
  let running = resumen.saldo_inicial;
  steps.push({ key: 'inicial', label: 'Saldo inicial', kind: 'total', start: 0, end: running, value: running });
  if (resumen.total_ingresos) {
    steps.push({
      key: 'ingresos', label: 'Ingresos', kind: 'ingreso',
      start: running, end: running + resumen.total_ingresos, value: resumen.total_ingresos,
    });
    running += resumen.total_ingresos;
  }
  const categorias = resumen.gastos_por_categoria || [];
  const visibles = categorias.length > maxCategories ? categorias.slice(0, maxCategories - 1) : categorias;
  const resto = categorias.slice(visibles.length).reduce((sum, c) => sum + c.total, 0);
  const gastos = resto ? [...visibles, { id: 'otros', nombre: 'Otros gastos', total: resto }] : visibles;
  for (const cat of gastos) {
    steps.push({
      key: `gasto-${cat.id ?? cat.nombre}`, label: cat.nombre, kind: 'gasto',
      start: running, end: running - cat.total, value: -cat.total,
    });
    running -= cat.total;
  }
  steps.push({ key: 'final', label: 'Saldo final', kind: 'total', start: 0, end: resumen.saldo_final, value: resumen.saldo_final });
  return steps;
}
