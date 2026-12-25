import { describe, expect, it } from 'vitest';
import { buildSceneModel, MAX_BAR_HEIGHT, MIN_BAR_HEIGHT } from './sceneModel';

const resumen = {
  moneda: 'ARS',
  total_ingresos: 1000,
  total_gastos: 400,
  resultado_mes: 600,
  ingresos_por_categoria: [
    { id: 'i2', nombre: 'Extra', total: 200, porcentaje: 20, movimientos: [] },
    { id: 'i1', nombre: 'Sueldo', total: 800, porcentaje: 80, movimientos: [{ id: 'm1', monto: 800 }] },
  ],
  gastos_por_categoria: [
    { id: 'g1', nombre: 'Comida', total: 300, porcentaje: 75, movimientos: [] },
    { id: 'g0', nombre: 'Vacía', total: 0, porcentaje: 0, movimientos: [] },
    { id: 'g2', nombre: 'Ocio', total: 100, porcentaje: 25, movimientos: [] },
  ],
};

describe('buildSceneModel', () => {
  it('turns every category with money into a bar, largest first, income and expenses in their own rows', () => {
    const model = buildSceneModel(resumen);

    const ingresos = model.bars.filter((b) => b.kind === 'ingreso');
    const gastos = model.bars.filter((b) => b.kind === 'gasto');
    expect(ingresos.map((b) => b.nombre)).toEqual(['Sueldo', 'Extra']);
    expect(gastos.map((b) => b.nombre)).toEqual(['Comida', 'Ocio']);
    expect(new Set(ingresos.map((b) => b.z)).size).toBe(1);
    expect(new Set(gastos.map((b) => b.z)).size).toBe(1);
    expect(ingresos[0].z).not.toBe(gastos[0].z);
    expect(ingresos[0].movimientos).toEqual([{ id: 'm1', monto: 800 }]);
    expect(model.bars.map((b) => b.id)).toEqual(['ingreso:i1', 'ingreso:i2', 'gasto:g1', 'gasto:g2']);
  });

  it('scales heights to the largest amount of the month, the result included', () => {
    const model = buildSceneModel(resumen);
    const height = (nombre) => model.bars.find((b) => b.nombre === nombre).height;

    expect(height('Sueldo')).toBeCloseTo(MAX_BAR_HEIGHT);
    expect(height('Comida') / height('Sueldo')).toBeCloseTo(300 / 800, 1);
    expect(model.result).toMatchObject({ id: 'resultado', kind: 'resultado', total: 600 });
    expect(model.result.height / height('Sueldo')).toBeCloseTo(600 / 800, 1);
  });

  it('keeps small amounts visible and marks a negative result', () => {
    const model = buildSceneModel({
      ...resumen,
      resultado_mes: -50,
      ingresos_por_categoria: [{ id: 'i', nombre: 'Poco', total: 1, porcentaje: 100 }],
      gastos_por_categoria: [{ id: 'g', nombre: 'Mucho', total: 100000, porcentaje: 100 }],
    });

    expect(model.bars[0].height).toBeGreaterThanOrEqual(MIN_BAR_HEIGHT);
    expect(model.result.total).toBe(-50);
    expect(model.result.negative).toBe(true);
  });

  it('centres each row on the platform', () => {
    const model = buildSceneModel(resumen);
    const row = model.bars.filter((b) => b.kind === 'gasto').map((b) => b.x);

    expect(row[0] + row[row.length - 1]).toBeCloseTo(0);
  });

  it('returns an empty scene for a month without movements', () => {
    const model = buildSceneModel({ moneda: 'USD', ingresos_por_categoria: [], gastos_por_categoria: [] });

    expect(model.bars).toEqual([]);
    expect(model.result.total).toBe(0);
    expect(model.empty).toBe(true);
  });
});
