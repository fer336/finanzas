import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import MonthlyReportView from './MonthlyReportView';
import { AmountVisibilityProvider, useAmountVisibility } from '../../../contexts/AmountVisibilityContext';

function PrivacyControl() {
  const { toggleAmountVisibility } = useAmountVisibility();
  return <button onClick={toggleAmountVisibility}>Privacidad</button>;
}

vi.mock('recharts', async (orig) => {
  const actual = await orig();
  return { ...actual, ResponsiveContainer: ({ children }) => <div style={{ width: 600, height: 260 }}>{children}</div> };
});

const resumen = (over = {}) => ({
  moneda: 'ARS', saldo_inicial: 1000, total_ingresos: 500, total_gastos: 300, saldo_final: 1200,
  resultado_mes: 200, tasa_ahorro: 40, cantidad_movimientos: 3,
  ingresos_por_categoria: [{ id: 's', nombre: 'Sueldo', color: '#4e913f', total: 500, porcentaje: 100, total_mes_anterior: 400 }],
  gastos_por_categoria: [{ id: 'c', nombre: 'Comida', color: '#e9444f', total: 300, porcentaje: 100, total_mes_anterior: 350 }],
  gastos_por_metodo_pago: [{ id: 'e', nombre: 'Efectivo', color: null, total: 300, porcentaje: 100 }],
  aportes_objetivos: 0,
  vencimientos: [{ id: 'v', nombre: 'Luz', monto: 80, fecha_vencimiento: '2026-11-10', estado: 'pendiente', fecha_pago: null }],
  total_vencimientos_pendientes: 80,
  comparacion_mes_anterior: {
    mes: '2026-10', total_ingresos: 400, total_gastos: 350, saldo_final: 1000, resultado_mes: 50, tasa_ahorro: 12.5,
  },
  ...over,
});

const report = (over = {}) => ({
  mes: '2026-11', estado: 'abierto', cerrado_en: null, puede_cerrar: true, motivo_no_cerrable: null,
  puede_reabrir: false, monedas: [resumen(), resumen({ moneda: 'USD', saldo_inicial: 10, total_ingresos: 0, total_gastos: 0, saldo_final: 10, resultado_mes: 0, tasa_ahorro: null })],
  ...over,
});

function setup(props = {}) {
  const handlers = {
    onChangeMonth: vi.fn(), onCloseMonth: vi.fn(), onReopenMonth: vi.fn(),
    onExportPdf: vi.fn(), onRetry: vi.fn(), onAddMovement: vi.fn(),
  };
  render(
    <AmountVisibilityProvider>
      <PrivacyControl />
      <MonthlyReportView
        mes="2026-11" moneda="ARS" report={report()} evolution={{ moneda: 'ARS', meses: [] }}
        status="success" isMobile={false} {...handlers} {...props}
      />
    </AmountVisibilityProvider>,
  );
  return handlers;
}

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('MonthlyReportView', () => {
  it('leads with the month result, its savings rate and the previous month', () => {
    setup();
    const result = screen.getByRole('group', { name: 'Resultado de Noviembre 2026 en ARS' });
    expect(within(result).getByText('+ARS 200,00')).toBeInTheDocument();
    expect(within(result).getByText('Entró más de lo que salió: te quedó el 40% de lo que ingresó.')).toBeInTheDocument();
    expect(within(result).getByText('En octubre: +ARS 50,00')).toBeInTheDocument();
  });

  it('compares income, expenses and savings with the previous month', () => {
    setup();
    const figures = screen.getByRole('list', { name: 'Ingresos, gastos y ahorro de Noviembre 2026 en ARS' });
    expect(within(figures).getByText('+ARS 500,00')).toBeInTheDocument();
    expect(within(figures).getByText('+25% contra octubre')).toBeInTheDocument();
    expect(within(figures).getByText('−ARS 300,00')).toBeInTheDocument();
    expect(within(figures).getByText('−14,3% contra octubre')).toBeInTheDocument();
    expect(within(figures).getByText('40%')).toBeInTheDocument();
    expect(within(figures).getByText('12,5% en octubre')).toBeInTheDocument();
  });

  it('says when more went out than came in', () => {
    setup({ report: report({ monedas: [resumen({ total_ingresos: 100, total_gastos: 300, resultado_mes: -200, tasa_ahorro: -200 })] }) });
    const result = screen.getByRole('group', { name: 'Resultado de Noviembre 2026 en ARS' });
    expect(within(result).getByText('−ARS 200,00')).toBeInTheDocument();
    expect(within(result).getByText('Salió más de lo que entró: gastaste ARS 200,00 por encima de tus ingresos.')).toBeInTheDocument();
  });

  it('keeps the balance of the month as secondary data', () => {
    setup();
    const saldo = screen.getByRole('group', { name: 'Saldo del mes en ARS' });
    expect(within(saldo).getByText('Saldo inicial del mes')).toBeInTheDocument();
    expect(within(saldo).getByText('ARS 1.000,00')).toBeInTheDocument();
    expect(within(saldo).getByText('ARS 1.200,00')).toBeInTheDocument();
  });

  it('shows every currency in the same report, without tabs', () => {
    const usd = resumen({
      moneda: 'USD', saldo_inicial: 0, total_ingresos: 400, total_gastos: 200, saldo_final: 200,
      resultado_mes: 200, tasa_ahorro: 50, cantidad_movimientos: 2,
      ingresos_por_categoria: [{ id: 'o', nombre: 'Ahorro', total: 400, porcentaje: 100 }],
      gastos_por_categoria: [{ id: 'a', nombre: 'Auto', total: 200, porcentaje: 100,
        movimientos: [{ id: 'u1', fecha: '2026-11-21', descripcion: 'Neumáticos', monto: 200, convertido_de: null }] }],
      gastos_por_metodo_pago: [], vencimientos: [],
    });
    setup({ report: report({ monedas: [resumen(), usd] }) });

    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Saldo del mes en ARS' })).toHaveTextContent('ARS 1.200,00');
    const dolares = screen.getByRole('group', { name: 'Resultado de Noviembre 2026 en USD' });
    expect(dolares).toHaveTextContent('+USD 200,00');
    expect(dolares).toHaveTextContent('+USD 400,00');
    expect(dolares).toHaveTextContent('−USD 200,00');
    expect(within(dolares).getByRole('group', { name: 'Saldo del mes en USD' })).toHaveTextContent('USD 200,00');

    const gastosUsd = screen.getByRole('list', { name: 'Gastos por categoría en USD' });
    fireEvent.click(within(gastosUsd).getByRole('button', { name: 'Auto: ver en qué se gastó' }));
    expect(screen.getByRole('list', { name: 'Gastos de Auto' })).toHaveTextContent('Neumáticos');
  });

  it('marks movements converted from dollars with the rate used', () => {
    setup({ report: report({ monedas: [resumen({
      ingresos_por_categoria: [{ id: 's', nombre: 'Sueldo', total: 600000, porcentaje: 100,
        movimientos: [{ id: 'm', fecha: '2026-11-03', descripcion: 'Venta de dólares', monto: 600000,
          convertido_de: { moneda: 'USD', monto: 400, tasa: 1500 } }] }],
    })] }) });

    fireEvent.click(screen.getByRole('button', { name: 'Sueldo: ver de dónde vino' }));
    const item = within(screen.getByRole('list', { name: 'Ingresos de Sueldo' })).getByRole('listitem');
    expect(item).toHaveTextContent('Venta de dólares');
    expect(item).toHaveTextContent('Convertido de USD 400,00 a ARS 1.500,00');
  });

  it('navigates months', () => {
    const h = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Mes anterior' }));
    expect(h.onChangeMonth).toHaveBeenCalledWith('2026-10');
  });

  it('asks for inline confirmation before closing the month', () => {
    const h = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar mes' }));
    const panel = screen.getByRole('region', { name: 'Confirmar cierre de Noviembre 2026' });
    expect(within(panel).getByText('ARS 1.200,00')).toBeInTheDocument();
    expect(within(panel).getByRole('radio', { name: /Empezar de 0/ })).toBeChecked();
    fireEvent.click(within(panel).getByRole('button', { name: 'Confirmar cierre' }));
    expect(h.onCloseMonth).toHaveBeenCalledTimes(1);
    expect(h.onCloseMonth).toHaveBeenCalledWith(false);
  });

  it('lets the user carry what was left over into the next month', () => {
    const h = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar mes' }));
    const carry = screen.getByRole('radio', { name: /Acumular lo que sobró.*Diciembre 2026 arranca con ARS 1\.200,00 y USD 10,00/ });
    fireEvent.click(carry);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar cierre' }));
    expect(h.onCloseMonth).toHaveBeenCalledWith(true);
  });

  it('does not offer carrying a month that ended without money left', () => {
    setup({ report: report({ monedas: [resumen({ saldo_final: -50 })] }) });
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar mes' }));
    expect(screen.getByRole('radio', { name: /Acumular lo que sobró.*No quedó saldo a favor/ })).toBeDisabled();
  });

  it('tells what happened with the leftover of a closed month', () => {
    const cerrado = { estado: 'cerrado', cerrado_en: '2026-12-02T10:00:00', puede_cerrar: false, puede_reabrir: true };
    setup({ report: report({ ...cerrado, saldo_acumulado: true }) });
    expect(screen.getByText(/Lo que sobró pasó a Diciembre 2026\./)).toBeInTheDocument();
    cleanup();
    setup({ report: report({ ...cerrado, saldo_acumulado: false }) });
    expect(screen.getByText(/Lo que sobró no se acumuló en Diciembre 2026\./)).toBeInTheDocument();
  });

  it('explains why an older closed month cannot be reopened', () => {
    setup({ report: report({
      estado: 'cerrado', cerrado_en: '2026-12-02T10:00:00', puede_cerrar: false, puede_reabrir: false,
      motivo_no_reabrible: 'Solo podés reabrir el último mes cerrado (2026-12).',
    }) });
    expect(screen.getByRole('button', { name: 'Reabrir mes' })).toBeDisabled();
    expect(screen.getByText('Solo podés reabrir el último mes cerrado (2026-12).')).toBeInTheDocument();
  });

  it('explains why a month cannot be closed', () => {
    setup({ report: report({ puede_cerrar: false, motivo_no_cerrable: 'Solo podés cerrar meses que ya terminaron.' }) });
    expect(screen.getByRole('button', { name: 'Cerrar mes' })).toBeDisabled();
    expect(screen.getByText('Solo podés cerrar meses que ya terminaron.')).toBeInTheDocument();
  });

  it('marks a closed month with text, not only color, and offers reopening', () => {
    const h = setup({ report: report({ estado: 'cerrado', cerrado_en: '2026-12-02T10:00:00', puede_cerrar: false, puede_reabrir: true }) });
    expect(screen.getByText('Mes cerrado')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cerrar mes' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reabrir mes' }));
    expect(h.onReopenMonth).toHaveBeenCalledTimes(1);
  });

  it('shows the server error of a failed action inline', () => {
    setup({ actionError: 'Primero cerrá 2026-10: los meses se cierran en orden.' });
    expect(screen.getByRole('alert')).toHaveTextContent('Primero cerrá 2026-10: los meses se cierran en orden.');
  });

  it('renders the empty month state', () => {
    const h = setup({ report: report({ monedas: [resumen({ cantidad_movimientos: 0, saldo_inicial: 0, total_ingresos: 0, total_gastos: 0, saldo_final: 0, gastos_por_categoria: [], ingresos_por_categoria: [], gastos_por_metodo_pago: [], vencimientos: [] })] }) });
    expect(screen.getByText('No hay movimientos en noviembre. Cargá tu primer movimiento o elegí otro mes.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cargar movimiento' }));
    expect(h.onAddMovement).toHaveBeenCalled();
  });

  it('renders loading and error states', () => {
    setup({ status: 'loading', report: null });
    expect(screen.getByLabelText('Cargando reporte')).toBeInTheDocument();
    cleanup();
    const h = setup({ status: 'error', report: null, error: 'Sin conexión' });
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(h.onRetry).toHaveBeenCalled();
  });

  it('lists category breakdowns and due payments with state text', () => {
    setup();
    const gastos = screen.getByRole('list', { name: 'Gastos por categoría en ARS' });
    expect(gastos).toHaveTextContent('Comida');
    expect(within(gastos).getByText('−14,3%')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Ingresos por categoría en ARS' })).toHaveTextContent('Sueldo');
    expect(screen.getByRole('table', { name: 'Gastos por método de pago' })).toHaveTextContent('Efectivo');
    expect(screen.getByRole('table', { name: 'Vencimientos del mes' })).toHaveTextContent('Pendiente');
  });

  it('expands an expense category to show what the money went to', () => {
    const movimientos = [
      { id: 'm1', fecha: '2026-11-05', descripcion: 'Supermercado', monto: 200 },
      { id: 'm2', fecha: '2026-11-12', descripcion: 'Verdulería', monto: 100 },
    ];
    setup({ report: report({ monedas: [resumen({
      gastos_por_categoria: [{ id: 'c', nombre: 'Comida', color: '#e9444f', total: 300, porcentaje: 100, total_mes_anterior: 350, movimientos }],
    })] }) });
    const toggle = screen.getByRole('button', { name: 'Comida: ver en qué se gastó' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('list', { name: 'Gastos de Comida' })).not.toBeInTheDocument();

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const items = within(screen.getByRole('list', { name: 'Gastos de Comida' })).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('05/11');
    expect(items[0]).toHaveTextContent('Supermercado');
    expect(items[0]).toHaveTextContent('ARS 200,00');
    expect(items[1]).toHaveTextContent('Verdulería');

    fireEvent.click(toggle);
    expect(screen.queryByRole('list', { name: 'Gastos de Comida' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Sueldo: ver/ })).not.toBeInTheDocument();
  });

  it('exports the PDF', () => {
    const h = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Descargar PDF' }));
    expect(h.onExportPdf).toHaveBeenCalled();
  });

  it('leads with the waterfall and the expense split of each currency, before the ledgers', () => {
    setup({
      report: report({
        monedas: [
          resumen({
            gastos_por_categoria: [
              { id: 'c', nombre: 'Comida', color: '#e9444f', total: 200, porcentaje: 66.7 },
              { id: 'l', nombre: 'Luz', color: '#3366cc', total: 100, porcentaje: 33.3 },
            ],
          }),
          resumen({ moneda: 'USD', saldo_inicial: 10, total_ingresos: 0, total_gastos: 0, saldo_final: 10, resultado_mes: 0, cantidad_movimientos: 0, ingresos_por_categoria: [], gastos_por_categoria: [] }),
        ],
      }),
    });

    const cascada = screen.getByRole('figure', { name: 'Cómo se armó el saldo en ARS' });
    const pasos = within(cascada).getByRole('table', { name: 'Saldo del mes en ARS, paso a paso' });
    expect(within(pasos).getAllByRole('row').map((r) => r.textContent)).toEqual([
      'PasoMonto',
      'Saldo inicial+ARS 1.000,00',
      'Ingresos+ARS 500,00',
      'Comida−ARS 200,00',
      'Luz−ARS 100,00',
      'Al terminar el mes+ARS 1.200,00',
    ]);

    const reparto = screen.getByRole('figure', { name: 'En qué se fue la plata en ARS' });
    const items = within(reparto).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Comida');
    expect(items[0]).toHaveTextContent('ARS 200,00');
    expect(items[0]).toHaveTextContent('66,7%');
    expect(items[1]).toHaveTextContent('Luz');

    // A currency without movements this month gets no charts.
    expect(screen.queryByRole('figure', { name: 'Cómo se armó el saldo en USD' })).not.toBeInTheDocument();
    // Charts come first, the ledgers follow.
    const ledger = screen.getByRole('heading', { name: 'Gastos' });
    expect(cascada.compareDocumentPosition(ledger) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(reparto.compareDocumentPosition(ledger) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(cascada.compareDocumentPosition(reparto) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('no longer offers the 3D view', () => {
    setup();
    expect(screen.queryByRole('button', { name: 'Vista interactiva' })).not.toBeInTheDocument();
  });

  it('opens the balance report on screen and downloads it from there', () => {
    const { onExportPdf } = setup();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ver reporte' }));
    const dialog = screen.getByRole('dialog', { name: 'Balance de Noviembre 2026' });
    expect(within(dialog).getByRole('table', { name: 'Saldo al terminar el mes' })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Descargar PDF' }));
    expect(onExportPdf).toHaveBeenCalledTimes(1);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar vista previa' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('hides amounts when privacy mode is on', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Privacidad' }));
    const eq = screen.getByRole('group', { name: 'Resultado de Noviembre 2026 en ARS' });
    expect(eq).not.toHaveTextContent('200,00');
    expect(within(eq).getAllByText(/\*\*\*\*/).length).toBeGreaterThan(0);
  });
});
