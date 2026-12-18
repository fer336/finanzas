import { describe, expect, it } from 'vitest';
import { formatMoney, monthLabel, shiftMonth, waterfallSteps } from './reportFormat';

const fmt = (n, { decimals = 2 } = {}) =>
  n.toLocaleString('es-AR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

describe('reportFormat', () => {
  it('names and shifts months across year boundaries', () => {
    expect(monthLabel('2026-11')).toBe('Noviembre 2026');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  });

  it('formats money with currency code and explicit sign', () => {
    expect(formatMoney(1234.5, 'USD', fmt)).toBe('USD 1.234,50');
    expect(formatMoney(-200, 'ARS', fmt)).toBe('−ARS 200,00');
    expect(formatMoney(50, 'ARS', fmt, { sign: true })).toBe('+ARS 50,00');
  });

  it('builds a waterfall that ends at the closing balance and folds small categories', () => {
    const resumen = {
      saldo_inicial: 1000, total_ingresos: 500, saldo_final: 900,
      gastos_por_categoria: [
        { id: 'a', nombre: 'Comida', total: 300 },
        { id: 'b', nombre: 'Luz', total: 200 },
        { id: 'c', nombre: 'Gas', total: 100 },
      ],
    };
    const steps = waterfallSteps(resumen, { maxCategories: 2 });

    expect(steps.map((s) => s.label)).toEqual(['Saldo inicial', 'Ingresos', 'Comida', 'Otros gastos', 'Saldo final']);
    expect(steps[3]).toMatchObject({ start: 1200, end: 900, value: -300 });
    expect(steps.at(-1)).toMatchObject({ start: 0, end: 900 });
  });
});
