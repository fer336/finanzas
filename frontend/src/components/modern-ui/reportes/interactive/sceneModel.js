// Pure layout of the interactive 3D report: which bars exist, how tall they are
// and where they stand. Kept free of three.js so it can be tested in jsdom.

import { monthResult } from '../reportFormat';

export const MAX_BAR_HEIGHT = 4;
export const MIN_BAR_HEIGHT = 0.12;
export const BAR_SPACING = 1.15;
/** Income stands in the back row, expenses in the front row, the result between them on the right. */
export const ROW_Z = { ingreso: -1.3, gasto: 1.3 };

function categories(list) {
  return (list || [])
    .filter((c) => Number(c.total) > 0)
    .sort((a, b) => Number(b.total) - Number(a.total));
}

function rowX(index, count) {
  return (index - (count - 1) / 2) * BAR_SPACING;
}

/**
 * @param {object} resumen one currency of the monthly report
 * @returns {{ moneda, bars, result, maxTotal, width, empty }}
 */
export function buildSceneModel(resumen) {
  const ingresos = categories(resumen?.ingresos_por_categoria);
  const gastos = categories(resumen?.gastos_por_categoria);
  const resultado = monthResult(resumen);
  const maxTotal = Math.max(...ingresos.map((c) => Number(c.total)), ...gastos.map((c) => Number(c.total)), Math.abs(resultado), 0);
  const height = (amount) =>
    maxTotal > 0 ? Math.max(MIN_BAR_HEIGHT, (Math.abs(Number(amount)) / maxTotal) * MAX_BAR_HEIGHT) : MIN_BAR_HEIGHT;

  const row = (kind, list) =>
    list.map((c, i) => ({
      id: `${kind}:${c.id ?? c.nombre}`,
      kind,
      nombre: c.nombre,
      color: c.color || null,
      total: Number(c.total),
      porcentaje: Number(c.porcentaje || 0),
      movimientos: c.movimientos || [],
      height: height(c.total),
      x: rowX(i, list.length),
      z: ROW_Z[kind],
    }));

  const bars = [...row('ingreso', ingresos), ...row('gasto', gastos)];
  const longest = Math.max(ingresos.length, gastos.length, 1);
  const width = longest * BAR_SPACING;

  return {
    moneda: resumen?.moneda || 'ARS',
    bars,
    result: {
      id: 'resultado',
      kind: 'resultado',
      nombre: 'Resultado del mes',
      total: resultado,
      negative: resultado < 0,
      height: height(resultado),
      x: width / 2 + BAR_SPACING,
      z: 0,
    },
    maxTotal,
    width,
    empty: bars.length === 0,
  };
}
