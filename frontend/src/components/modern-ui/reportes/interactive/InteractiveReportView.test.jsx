import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import InteractiveReportView from './InteractiveReportView';

const scene = { setModel: vi.fn(), select: vi.fn(), dispose: vi.fn() };
const sceneModule = vi.hoisted(() => ({
  isWebGLAvailable: vi.fn(() => true),
  createBalanceScene: vi.fn(),
}));
vi.mock('./balanceScene', () => sceneModule);

const formatAmount = (value, { decimals = 2 } = {}) =>
  Number(value).toLocaleString('es-AR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

const ars = {
  moneda: 'ARS', total_ingresos: 1000, total_gastos: 300, resultado_mes: 700, saldo_inicial: 0, saldo_final: 700,
  ingresos_por_categoria: [{ id: 'i1', nombre: 'Sueldo', total: 1000, porcentaje: 100, movimientos: [] }],
  gastos_por_categoria: [{
    id: 'g1', nombre: 'Comida', total: 300, porcentaje: 100,
    movimientos: [{ id: 'm1', fecha: '2026-12-07', descripcion: 'Empanadas', monto: 300, convertido_de: null }],
  }],
};
const usd = {
  moneda: 'USD', total_ingresos: 400, total_gastos: 200, resultado_mes: 200, saldo_inicial: 0, saldo_final: 200,
  ingresos_por_categoria: [{ id: 'o', nombre: 'Ahorro', total: 400, porcentaje: 100, movimientos: [] }],
  gastos_por_categoria: [{ id: 'a', nombre: 'Auto', total: 200, porcentaje: 100, movimientos: [] }],
};

function setup(props = {}) {
  const onClose = vi.fn();
  const onExportPdf = vi.fn();
  render(
    <InteractiveReportView
      mes="2026-12"
      report={{ mes: '2026-12', monedas: [ars, usd] }}
      primera="ARS"
      formatAmount={formatAmount}
      onClose={onClose}
      onExportPdf={onExportPdf}
      {...props}
    />,
  );
  return { onClose, onExportPdf };
}

beforeEach(() => {
  sceneModule.isWebGLAvailable.mockReturnValue(true);
  sceneModule.createBalanceScene.mockImplementation(() => scene);
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('InteractiveReportView', () => {
  it('opens as a dialog for the month and draws the 3D scene of the first currency', async () => {
    setup();

    const dialog = screen.getByRole('dialog', { name: 'Vista interactiva de Diciembre 2026' });
    expect(dialog).toBeInTheDocument();
    await act(async () => {});
    expect(sceneModule.createBalanceScene).toHaveBeenCalledTimes(1);
    const [, options] = sceneModule.createBalanceScene.mock.calls[0];
    expect(options.model.moneda).toBe('ARS');
    expect(options.model.bars.map((b) => b.nombre)).toEqual(['Sueldo', 'Comida']);
    expect(within(dialog).getByText('+ARS 700,00')).toBeInTheDocument();
  });

  it('lists the same categories as buttons; choosing one highlights its bar and shows its movements', async () => {
    setup();
    await act(async () => {});

    fireEvent.click(screen.getByRole('button', { name: /Comida.*ARS 300,00/ }));

    expect(scene.select).toHaveBeenLastCalledWith('gasto:g1');
    const detalle = screen.getByRole('region', { name: 'Detalle de Comida' });
    expect(detalle).toHaveTextContent('Empanadas');
    expect(detalle).toHaveTextContent('07/12');
  });

  it('opens the detail when a bar is touched in the scene', async () => {
    setup();
    await act(async () => {});
    const { onSelect } = sceneModule.createBalanceScene.mock.calls[0][1];

    act(() => onSelect('ingreso:i1'));

    expect(screen.getByRole('region', { name: 'Detalle de Sueldo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sueldo/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('switches currency and redraws the scene in dollars', async () => {
    setup();
    await act(async () => {});

    fireEvent.click(screen.getByRole('button', { name: 'Dólares' }));

    expect(scene.setModel).toHaveBeenLastCalledWith(expect.objectContaining({ moneda: 'USD' }));
    expect(screen.getByRole('button', { name: /Auto.*USD 200,00/ })).toBeInTheDocument();
  });

  it('redraws the scene when the report changes while it is open', async () => {
    const view = render(
      <InteractiveReportView mes="2026-12" report={{ mes: '2026-12', monedas: [ars] }} primera="ARS"
        formatAmount={formatAmount} onClose={vi.fn()} onExportPdf={vi.fn()} />,
    );
    await act(async () => {});
    const updated = { ...ars, gastos_por_categoria: [{ ...ars.gastos_por_categoria[0], nombre: 'Supermercado' }] };

    view.rerender(
      <InteractiveReportView mes="2026-12" report={{ mes: '2026-12', monedas: [updated] }} primera="ARS"
        formatAmount={formatAmount} onClose={vi.fn()} onExportPdf={vi.fn()} />,
    );

    expect(scene.setModel).toHaveBeenLastCalledWith(
      expect.objectContaining({ bars: expect.arrayContaining([expect.objectContaining({ nombre: 'Supermercado' })]) }),
    );
  });

  it('downloads the PDF and closes with the button or Escape', async () => {
    const { onClose, onExportPdf } = setup();
    await act(async () => {});

    fireEvent.click(screen.getByRole('button', { name: 'Descargar PDF' }));
    expect(onExportPdf).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar vista interactiva' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('frees the scene when it closes', async () => {
    setup();
    await act(async () => {});

    cleanup();

    expect(scene.dispose).toHaveBeenCalledTimes(1);
  });

  it('explains when the device cannot draw 3D and keeps the list usable', async () => {
    sceneModule.isWebGLAvailable.mockReturnValue(false);
    setup();
    await act(async () => {});

    expect(screen.getByText(/no puede dibujar la vista 3D/)).toBeInTheDocument();
    expect(sceneModule.createBalanceScene).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /Comida/ })).toBeInTheDocument();
  });
});
