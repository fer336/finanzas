import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ModernReportesView from './ModernReportesView';
import { AmountVisibilityProvider } from '../../../contexts/AmountVisibilityContext';
import apiServices from '../../../services/api';
import { currentMonth, shiftMonth } from './reportFormat';

vi.mock('../../../hooks/use-mobile', () => ({ useIsMobile: () => false }));
vi.mock('../../../services/api', () => ({
  default: {
    reportesMensualesApi: { getMensual: vi.fn(), getEvolucion: vi.fn(), cerrar: vi.fn(), reabrir: vi.fn() },
  },
}));

const api = apiServices.reportesMensualesApi;
const previousMonth = shiftMonth(currentMonth(), -1);
const resumen = {
  moneda: 'ARS', saldo_inicial: 0, total_ingresos: 100, total_gastos: 40, saldo_final: 60, cantidad_movimientos: 2,
  ingresos_por_categoria: [], gastos_por_categoria: [], gastos_por_metodo_pago: [], vencimientos: [],
  aportes_objetivos: 0, comparacion_mes_anterior: null,
};
const report = (over = {}) => ({
  mes: previousMonth, estado: 'abierto', cerrado_en: null, puede_cerrar: true, motivo_no_cerrable: null,
  puede_reabrir: false, monedas: [resumen], ...over,
});

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AmountVisibilityProvider><ModernReportesView onAddMovement={vi.fn()} /></AmountVisibilityProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('ModernReportesView', () => {
  it('loads the previous month and its evolution', async () => {
    api.getMensual.mockResolvedValue(report());
    api.getEvolucion.mockResolvedValue({ moneda: 'ARS', meses: [] });
    setup();

    expect(await screen.findByText('ARS 60,00')).toBeInTheDocument();
    expect(api.getMensual).toHaveBeenCalledWith(previousMonth);
    await waitFor(() => expect(api.getEvolucion).toHaveBeenCalledWith(previousMonth, 'ARS', 12));
  });

  it('closes the month and shows the closed state', async () => {
    api.getMensual.mockResolvedValue(report());
    api.getEvolucion.mockResolvedValue({ moneda: 'ARS', meses: [] });
    api.cerrar.mockResolvedValue(report({ estado: 'cerrado', puede_cerrar: false, puede_reabrir: true }));
    setup();

    fireEvent.click(await screen.findByRole('button', { name: 'Cerrar mes' }));
    fireEvent.click(screen.getByRole('radio', { name: /Acumular lo que sobró/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar cierre' }));

    expect(await screen.findByText('Mes cerrado')).toBeInTheDocument();
    expect(api.cerrar).toHaveBeenCalledWith(previousMonth, true);
  });

  it('shows the server reason when closing is refused', async () => {
    api.getMensual.mockResolvedValue(report());
    api.getEvolucion.mockResolvedValue({ moneda: 'ARS', meses: [] });
    api.cerrar.mockRejectedValue(new Error('Primero cerrá 2026-09: los meses se cierran en orden.'));
    setup();

    fireEvent.click(await screen.findByRole('button', { name: 'Cerrar mes' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar cierre' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Primero cerrá 2026-09: los meses se cierran en orden.');
  });
});
