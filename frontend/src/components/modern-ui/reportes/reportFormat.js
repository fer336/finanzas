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

/** Month result (income − expenses); falls back to the totals for older payloads. */
export function monthResult(resumen) {
  if (!resumen) return 0;
  return resumen.resultado_mes ?? (resumen.total_ingresos || 0) - (resumen.total_gastos || 0);
}

/** Share of income kept, in percent; null when nothing came in. */
export function savingsRate(resumen) {
  if (!resumen) return null;
  if (resumen.tasa_ahorro !== undefined) return resumen.tasa_ahorro;
  return resumen.total_ingresos ? (monthResult(resumen) / resumen.total_ingresos) * 100 : null;
}

/** Percent change from `previous` to `current`; null when there is no base to compare with. */
export function percentChange(current, previous) {
  if (!previous) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

/** "+25%", "−14,3%", "0%". */
export function signedPercent(value) {
  const rounded = Math.round(value * 10) / 10;
  const body = Math.abs(rounded).toLocaleString('es-AR', { maximumFractionDigits: 1 });
  if (rounded === 0) return '0%';
  return `${rounded < 0 ? '−' : '+'}${body}%`;
}

/**
 * Waterfall of the month: it starts at the opening balance loaded for this month
 * (or at zero), income goes up, each expense category comes down, currency
 * exchanges move it either way, and the last
 * bar is the balance at month end. Nothing is carried over from earlier months.
 * Beyond `maxCategories` the smallest expense categories fold into "Otros gastos".
 */
export function waterfallSteps(resumen, { maxCategories = 5 } = {}) {
  const steps = [];
  let running = Number(resumen.saldo_inicial) || 0;
  if (running) {
    steps.push({ key: 'saldo-inicial', label: 'Saldo inicial', kind: 'total', start: 0, end: running, value: running });
  }
  if (resumen.total_ingresos) {
    steps.push({
      key: 'ingresos', label: 'Ingresos', kind: 'ingreso',
      start: running, end: running + resumen.total_ingresos, value: resumen.total_ingresos,
    });
    running += resumen.total_ingresos;
  }
  for (const cat of foldCategories(resumen.gastos_por_categoria || [], maxCategories)) {
    steps.push({
      key: `gasto-${cat.id ?? cat.nombre}`, label: cat.nombre, kind: 'gasto',
      start: running, end: running - cat.total, value: -cat.total,
    });
    running -= cat.total;
  }
  const cambios = Number(resumen.cambios_neto) || 0;
  if (cambios) {
    steps.push({
      key: 'cambios-moneda', label: 'Cambios', kind: 'cambio',
      start: running, end: running + cambios, value: cambios,
    });
    running += cambios;
  }
  const final = resumen.saldo_final ?? running;
  steps.push({ key: 'saldo-final', label: 'Al terminar el mes', kind: 'total', start: 0, end: final, value: final });
  return steps;
}

/** Id of the folded bucket; cannot clash with a real category id. */
export const OTHERS_ID = '__otros__';

/** Largest first, without empty categories; beyond `max` the rest folds into "Otros gastos". */
function foldCategories(categorias, max) {
  const ordenadas = categorias
    .filter((c) => Number(c.total) > 0)
    .sort((a, b) => Number(b.total) - Number(a.total));
  if (ordenadas.length <= max) return ordenadas;
  const visibles = ordenadas.slice(0, max - 1);
  const resto = ordenadas.slice(max - 1).reduce((sum, c) => sum + Number(c.total), 0);
  return [...visibles, { id: OTHERS_ID, nombre: 'Otros gastos', color: null, total: resto }];
}

/** Share of the month's expenses per category, for the split bar. */
export function expenseSplit(resumen, { maxSegments = 6 } = {}) {
  const categorias = foldCategories(resumen?.gastos_por_categoria || [], maxSegments);
  const total = categorias.reduce((sum, c) => sum + Number(c.total), 0);
  if (!total) return [];
  return categorias.map((c) => ({
    id: c.id ?? c.nombre,
    nombre: c.nombre,
    color: c.color || null,
    total: Number(c.total),
    porcentaje: (Number(c.total) / total) * 100,
  }));
}
