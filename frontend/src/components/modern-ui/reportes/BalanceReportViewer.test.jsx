import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import BalanceReportViewer from './BalanceReportViewer';
import { AmountVisibilityProvider } from '../../../contexts/AmountVisibilityContext';

const resumen = (over = {}) => ({
  moneda: 'ARS', saldo_inicial: 1000, total_ingresos: 500, total_gastos: 300, saldo_final: 1200,
  resultado_mes: 200, tasa_ahorro: 40, cantidad_movimientos: 3,
  ingresos_por_categoria: [{
    id: 's', nombre: 'Sueldo', total: 500, porcentaje: 100,
    movimientos: [{ id: 'm1', fecha: '2026-11-02', descripcion: 'Sueldo noviembre', monto: 500, convertido_de: { moneda: 'USD', monto: 0.5, tasa: 1000 } }],
  }],
  gastos_por_categoria: [{
    id: 'c', nombre: 'Comida', total: 300, porcentaje: 100,
    movimientos: [{ id: 'm2', fecha: '2026-11-05', descripcion: 'Supermercado', monto: 300, convertido_de: null }],
  }],
  gastos_por_metodo_pago: [{ id: 'e', nombre: 'Efectivo', total: 300, porcentaje: 100 }],
  aportes_objetivos: 0,
  vencimientos: [{ id: 'v', nombre: 'Luz', monto: 80, fecha_vencimiento: '2026-11-10', estado: 'pendiente' }],
  comparacion_mes_anterior: { mes: '2026-10', total_ingresos: 400, total_gastos: 350, resultado_mes: 50 },
  ...over,
});

const report = (monedas = [resumen()]) => ({ mes: '2026-11', estado: 'abierto', monedas });

function setup(props = {}) {
  const handlers = { onClose: vi.fn(), onDownload: vi.fn() };
  render(
    <AmountVisibilityProvider>
      <BalanceReportViewer open report={report()} moneda="ARS" generatedAt={new Date(2026, 11, 26)} {...handlers} {...props} />
    </AmountVisibilityProvider>,
  );
  return handlers;
}

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('BalanceReportViewer', () => {
  it('shows the balance report as a document, with the month result and the opening balance', () => {
    setup();
    const dialog = screen.getByRole('dialog', { name: 'Balance de Noviembre 2026' });
    const result = within(dialog).getByRole('table', { name: 'Resultado del mes en ARS' });
    expect(within(result).getByRole('row', { name: /Ingresos \+ARS 500,00/ })).toBeInTheDocument();
    expect(within(result).getByRole('row', { name: /Gastos −ARS 300,00/ })).toBeInTheDocument();
    expect(within(result).getByRole('row', { name: /Resultado del mes \+ARS 200,00/ })).toBeInTheDocument();
    expect(within(dialog).getByText('Ahorro: 40% de los ingresos. En octubre: +ARS 50,00')).toBeInTheDocument();
    const saldo = within(dialog).getByRole('table', { name: 'Saldo del mes en ARS' });
    expect(within(saldo).getByRole('row', { name: /Saldo inicial del mes ARS 1.000,00/ })).toBeInTheDocument();
    expect(within(saldo).getByRole('row', { name: /Al terminar el mes ARS 1.200,00/ })).toBeInTheDocument();
  });

  it('lists every category with what the money went to, conversions included', () => {
    setup();
    const ingresos = screen.getByRole('table', { name: 'Ingresos por categoría en ARS' });
    expect(within(ingresos).getByRole('row', { name: /Sueldo ARS 500,00 100%/ })).toBeInTheDocument();
    expect(within(ingresos).getByText('Sueldo noviembre')).toBeInTheDocument();
    expect(within(ingresos).getByText('Convertido de USD 0,50 a ARS 1.000,00')).toBeInTheDocument();
    const gastos = screen.getByRole('table', { name: 'Gastos por categoría en ARS' });
    expect(within(gastos).getByText('Supermercado')).toBeInTheDocument();
    expect(within(gastos).getByText('05/11')).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Gastos por método de pago en ARS' })).toHaveTextContent('Efectivo');
    const vencimientos = screen.getByRole('table', { name: 'Vencimientos del mes en ARS' });
    expect(within(vencimientos).getByRole('row', { name: /Luz 10\/11\/2026 ARS 80,00 Pendiente/ })).toBeInTheDocument();
    expect(screen.getByText('Generado el 26/12/2026')).toBeInTheDocument();
  });

  it('puts every currency balance up front and gives each currency its own section', () => {
    setup({ report: report([resumen(), resumen({ moneda: 'USD', saldo_final: 75, gastos_por_categoria: [] })]) });
    const saldos = screen.getByRole('table', { name: 'Saldo al terminar el mes' });
    expect(within(saldos).getByRole('row', { name: /Pesos - ARS ARS 1.200,00/ })).toBeInTheDocument();
    expect(within(saldos).getByRole('row', { name: /Dólares - USD USD 75,00/ })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Dólares - USD' })).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Gastos por categoría en USD' })).toHaveTextContent('Sin gastos este mes.');
  });

  it('downloads the same report as a PDF and closes', () => {
    const { onDownload, onClose } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Descargar PDF' }));
    expect(onDownload).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar vista previa' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('renders nothing while closed', () => {
    setup({ open: false });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
