import { describe, expect, it } from 'vitest';
import {
  formatMoney, monthLabel, monthResult, percentChange, savingsRate, shiftMonth, signedPercent, waterfallSteps, expenseSplit, OTHERS_ID,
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

  it('builds the waterfall from the opening balance to the month-end balance and folds small categories', () => {
    const resumen = {
      saldo_inicial: 1000, total_ingresos: 500, total_gastos: 600, saldo_final: 900,
      gastos_por_categoria: [
        { id: 'a', nombre: 'Comida', total: 300 },
        { id: 'b', nombre: 'Luz', total: 200 },
        { id: 'c', nombre: 'Gas', total: 100 },
      ],
    };
    const steps = waterfallSteps(resumen, { maxCategories: 2 });

    expect(steps.map((s) => s.label)).toEqual(['Saldo inicial', 'Ingresos', 'Comida', 'Otros gastos', 'Al terminar el mes']);
    expect(steps[0]).toMatchObject({ kind: 'total', start: 0, end: 1000, value: 1000 });
    expect(steps[1]).toMatchObject({ kind: 'ingreso', start: 1000, end: 1500, value: 500 });
    expect(steps[3]).toMatchObject({ kind: 'gasto', start: 1200, end: 900, value: -300 });
    expect(steps.at(-1)).toMatchObject({ kind: 'total', start: 0, end: 900, value: 900 });
  });

  it('starts the waterfall at zero when the month has no opening balance', () => {
    const steps = waterfallSteps({
      saldo_inicial: 0, total_ingresos: 500, total_gastos: 700, saldo_final: -200,
      gastos_por_categoria: [{ id: 'a', nombre: 'Alquiler', total: 700 }],
    });

    expect(steps.map((s) => s.label)).toEqual(['Ingresos', 'Alquiler', 'Al terminar el mes']);
    expect(steps[0]).toMatchObject({ start: 0, end: 500 });
    expect(steps.at(-1)).toMatchObject({ start: 0, end: -200, value: -200 });
  });

  it('splits the expenses by category, largest first, folding the rest into one segment', () => {
    const split = expenseSplit({
      total_gastos: 1000,
      gastos_por_categoria: [
        { id: 'b', nombre: 'Luz', color: '#111111', total: 150 },
        { id: 'a', nombre: 'Comida', color: '#222222', total: 600 },
        { id: 'c', nombre: 'Gas', color: null, total: 100 },
        { id: 'd', nombre: 'Kiosco', color: '#333333', total: 100 },
        { id: 'e', nombre: 'Vacía', color: '#444444', total: 0 },
        { id: 'otros', nombre: 'Peaje', color: '#555555', total: 50 },
      ],
    }, { maxSegments: 4 });

    expect(split.map((s) => s.nombre)).toEqual(['Comida', 'Luz', 'Gas', 'Otros gastos']);
    expect(split[0]).toMatchObject({ id: 'a', color: '#222222', total: 600, porcentaje: 60 });
    expect(split[2]).toMatchObject({ color: null, porcentaje: 10 });
    expect(new Set(split.map((s) => s.id)).size).toBe(split.length);
    expect(split[3]).toMatchObject({ id: OTHERS_ID, total: 150, porcentaje: 15, color: null });
    expect(expenseSplit({ total_gastos: 0, gastos_por_categoria: [] })).toEqual([]);
  });

  it('shows currency exchanges as their own step between expenses and the final balance', () => {
    const steps = waterfallSteps({
      saldo_inicial: 0, total_ingresos: 0, cambios_neto: 340000, saldo_final: 90000,
      gastos_por_categoria: [{ id: 'a', nombre: 'Servicios', total: 250000 }],
    });
    expect(steps.map((s) => [s.kind, s.value])).toEqual([['gasto', -250000], ['cambio', 340000], ['total', 90000]]);
    expect(steps[1]).toMatchObject({ start: -250000, end: 90000 });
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
