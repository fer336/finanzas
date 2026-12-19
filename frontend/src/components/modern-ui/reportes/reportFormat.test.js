import { describe, expect, it } from 'vitest';
import {
  formatMoney, monthLabel, monthResult, percentChange, savingsRate, shiftMonth, signedPercent, waterfallSteps,
} from './reportFormat';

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

  it('builds a month-only waterfall that ends at the month result and folds small categories', () => {
    const resumen = {
      saldo_inicial: 1000, total_ingresos: 500, total_gastos: 600, saldo_final: 900,
      gastos_por_categoria: [
        { id: 'a', nombre: 'Comida', total: 300 },
        { id: 'b', nombre: 'Luz', total: 200 },
        { id: 'c', nombre: 'Gas', total: 100 },
      ],
    };
    const steps = waterfallSteps(resumen, { maxCategories: 2 });

    expect(steps.map((s) => s.label)).toEqual(['Ingresos', 'Comida', 'Otros gastos', 'Resultado']);
    expect(steps[0]).toMatchObject({ start: 0, end: 500 });
    expect(steps[2]).toMatchObject({ start: 200, end: -100, value: -300 });
    expect(steps.at(-1)).toMatchObject({ start: 0, end: -100, value: -100 });
  });

  it('computes the month result, savings rate and signed changes', () => {
    expect(monthResult({ total_ingresos: 500, total_gastos: 300 })).toBe(200);
    expect(savingsRate({ total_ingresos: 500, total_gastos: 300 })).toBe(40);
    expect(savingsRate({ total_ingresos: 0, total_gastos: 300 })).toBeNull();
    expect(percentChange(300, 350)).toBeCloseTo(-14.2857);
    expect(percentChange(300, 0)).toBeNull();
    expect(signedPercent(25)).toBe('+25%');
    expect(signedPercent(-14.2857)).toBe('−14,3%');
  });
});
