import { describe, expect, it, vi } from 'vitest';

const saved = vi.hoisted(() => []);
vi.mock('jspdf', async (orig) => {
  const { default: RealPdf } = await orig();
  class RecordingPdf extends RealPdf {
    constructor(...args) {
      super(...args);
      this.save = (name) => saved.push(name); // jsPDF assigns save per instance
    }
  }
  return { default: RecordingPdf };
});
import { exportarBalancePdf, formatPdfMoney, pdfFileName } from './exportarBalancePdf';

const resumen = {
  moneda: 'USD', saldo_inicial: 100, total_ingresos: 50, total_gastos: 30, saldo_final: 120,
  resultado_mes: 20, tasa_ahorro: 40,
  ingresos_por_categoria: [{ id: 's', nombre: 'Sueldo', total: 50, porcentaje: 100 }],
  gastos_por_categoria: [{ id: 'c', nombre: 'Comida', total: 30, porcentaje: 100 }],
  gastos_por_metodo_pago: [],
  vencimientos: [{ id: 'v', nombre: 'Luz', monto: 10, fecha_vencimiento: '2026-11-10', estado: 'pagado' }],
  aportes_objetivos: 0,
  comparacion_mes_anterior: { mes: '2026-10', total_ingresos: 40, total_gastos: 50, saldo_final: 100, resultado_mes: -10, tasa_ahorro: -25 },
};
const report = { mes: '2026-11', estado: 'cerrado', monedas: [resumen] };
const pesos = {
  ...resumen, moneda: 'ARS', saldo_inicial: 1000, total_ingresos: 600000, total_gastos: 500, saldo_final: 600500,
  ingresos_por_categoria: [{
    id: 'o', nombre: 'Otros ingresos', total: 600000, porcentaje: 100,
    movimientos: [{ id: 'c', fecha: '2026-11-03', descripcion: 'Venta USD', monto: 600000,
      convertido_de: { moneda: 'USD', monto: 400, tasa: 1500 } }],
  }],
  gastos_por_categoria: [{
    id: 'x', nombre: 'Ocio', total: 500, porcentaje: 100,
    movimientos: [{ id: 'b', fecha: '2026-11-16', descripcion: 'Cerveza \u{1F37A}', monto: 500, convertido_de: null }],
  }],
  vencimientos: [],
};

describe('exportarBalancePdf', () => {
  it('formats amounts with an ASCII sign the PDF font can render', () => {
    expect(formatPdfMoney(-30, 'USD', { sign: true })).toBe('-USD 30,00');
    expect(formatPdfMoney(50, 'USD', { sign: true })).toBe('+USD 50,00');
    expect(pdfFileName('2026-11', 'USD')).toBe('balance-2026-11-USD.pdf');
  });

  it('leads with the month result and keeps the balance of the month secondary', () => {
    const content = exportarBalancePdf({ report, save: false }).output();

    for (const fragment of ['Resultado del mes', '+USD 20,00', 'Ahorro: 40% de los ingresos', 'Octubre: -USD 10,00', 'Saldo del mes', 'Saldo inicial del mes']) {
      expect(content).toContain(`(${fragment})`);
    }
    expect(content).not.toContain('(Saldo acumulado)');
    expect(content.indexOf('(Resultado del mes)')).toBeLessThan(content.indexOf('(Saldo del mes)'));
  });

  it('lists under each expense category what the money went to', () => {
    const conDetalle = {
      ...resumen,
      gastos_por_categoria: [{
        id: 'c', nombre: 'Comida', total: 30, porcentaje: 100,
        movimientos: [
          { id: 'm1', fecha: '2026-11-05', descripcion: 'Supermercado', monto: 20 },
          { id: 'm2', fecha: '2026-11-12', descripcion: 'Kiosco', monto: 10 },
        ],
      }],
    };
    const content = exportarBalancePdf({ report: { ...report, monedas: [conDetalle] }, save: false }).output();

    for (const fragment of ['05/11', 'Supermercado', 'USD 20,00', '12/11', 'Kiosco', 'USD 10,00']) {
      expect(content).toContain(`(${fragment})`);
    }
    const comida = content.indexOf('(Comida)');
    expect(comida).toBeLessThan(content.indexOf('(Supermercado)'));
    expect(content.indexOf('(Supermercado)')).toBeLessThan(content.indexOf('(Kiosco)'));
    expect(content.indexOf('(Kiosco)')).toBeLessThan(content.indexOf('(Gastos por m'));
  });

  it('writes the result, breakdowns and due payments, and saves with the month and currency', () => {
    const pdf = exportarBalancePdf({ report, generatedAt: new Date(2026, 11, 2) });

    const content = pdf.output();
    for (const fragment of [
      'Noviembre 2026 - USD', 'Mes cerrado', 'USD 100,00', '+USD 50,00', '-USD 30,00', 'USD 120,00',
      'Comida', 'Sin gastos este mes.', 'Luz', '10/11/2026', 'Pagado', 'Generado el 2/12/2026',
    ]) {
      expect(content).toContain(`(${fragment})`);
    }
    expect(saved).toEqual(['balance-2026-11-USD.pdf']);
  });

  it('puts every currency in one PDF, pesos first, with the balance of each', () => {
    const content = exportarBalancePdf({
      report: { ...report, monedas: [resumen, pesos] }, primera: 'ARS', save: false,
    }).output();

    for (const fragment of ['Noviembre 2026', 'Saldo al terminar el mes', 'ARS 600.500,00', 'USD 120,00',
      'Pesos - ARS', 'Dolares - USD']) {
      expect(content).toContain(`(${fragment})`);
    }
    expect(content.indexOf('(Pesos - ARS)')).toBeLessThan(content.indexOf('(Dolares - USD)'));
    expect(pdfFileName('2026-11')).toBe('balance-2026-11.pdf');
  });

  it('says which pesos came from dollars and drops characters the PDF font cannot draw', () => {
    const content = exportarBalancePdf({ report: { ...report, monedas: [pesos] }, save: false }).output();

    expect(content).toContain('(Venta USD)');
    expect(content).toContain('(Convertido de USD 400,00 a ARS 1.500,00)');
    expect(content).toContain('(Cerveza)');
  });
});
