import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ModernPatrimonioView from './ModernPatrimonioView';
import { AmountVisibilityProvider } from '../../../contexts/AmountVisibilityContext';
import apiServices from '../../../services/api';
import { currentMonth } from '../reportes/reportFormat';

vi.mock('../../../hooks/use-mobile', () => ({ useIsMobile: () => false }));
vi.mock('../../../services/api', () => ({
  default: {
    patrimonioApi: {
      get: vi.fn(), createItem: vi.fn(), updateItem: vi.fn(), deleteItem: vi.fn(),
    },
  },
}));

const api = apiServices.patrimonioApi;

const summary = {
  mes: currentMonth(),
  monedas: [
    {
      moneda: 'ARS',
      activos: [
        { origen: 'saldo', id: null, nombre: 'Dinero disponible', categoria: 'efectivo', monto: 1300, notas: null },
        { origen: 'objetivos', id: null, nombre: 'Ahorro en objetivos', categoria: 'ahorro', monto: 300, notas: null },
        { origen: 'manual', id: 'auto-1', nombre: 'Auto', categoria: 'vehiculo', monto: 5000000, notas: 'Modelo 2019' },
      ],
      pasivos: [
        { origen: 'prestamo', id: 'p-1', nombre: 'Banco', categoria: 'prestamo', monto: 1000, notas: null },
        { origen: 'vencimiento', id: 'v-1', nombre: 'Luz', categoria: 'cuenta_a_pagar', monto: 150, notas: null },
      ],
      total_activos: 5001600,
      total_pasivos: 1150,
      patrimonio_neto: 5000450,
    },
    {
      moneda: 'USD',
      activos: [{ origen: 'manual', id: 'usd-1', nombre: 'Dólares billete', categoria: 'efectivo', monto: 400, notas: null }],
      pasivos: [],
      total_activos: 400,
      total_pasivos: 0,
      patrimonio_neto: 400,
    },
  ],
};

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AmountVisibilityProvider><ModernPatrimonioView /></AmountVisibilityProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('ModernPatrimonioView', () => {
  it('shows what you own, what you owe and the net worth of each currency', async () => {
    api.get.mockResolvedValue(summary);
    setup();

    const pesos = await screen.findByRole('region', { name: 'Patrimonio en pesos' });
    expect(api.get).toHaveBeenCalledWith(currentMonth());
    expect(within(pesos).getByText('ARS 5.000.450,00')).toBeInTheDocument();

    const activos = within(pesos).getByRole('table', { name: 'Lo que tenés en ARS' });
    expect(within(activos).getByText('Dinero disponible')).toBeInTheDocument();
    expect(within(activos).getByText('Del balance del mes')).toBeInTheDocument();
    expect(within(activos).getByText('De tus objetivos')).toBeInTheDocument();
    expect(within(activos).getByText('Modelo 2019')).toBeInTheDocument();
    expect(within(activos).getByText('ARS 5.001.600,00')).toBeInTheDocument();

    const pasivos = within(pesos).getByRole('table', { name: 'Lo que debés en ARS' });
    expect(within(pasivos).getByText('Préstamo')).toBeInTheDocument();
    expect(within(pasivos).getByText('Vencimiento impago')).toBeInTheDocument();
    expect(within(pasivos).getByText('ARS 1.150,00')).toBeInTheDocument();

    const dolares = screen.getByRole('region', { name: 'Patrimonio en dólares' });
    expect(within(within(dolares).getByRole('table', { name: 'Lo que debés en USD' })).getByText('No debés nada en USD.'))
      .toBeInTheDocument();
  });

  it('only lets you edit or delete what you recorded by hand', async () => {
    api.get.mockResolvedValue(summary);
    setup();

    await screen.findByRole('region', { name: 'Patrimonio en pesos' });
    expect(screen.getByRole('button', { name: 'Editar Auto' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar Dinero disponible' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Eliminar Banco' })).not.toBeInTheDocument();
  });

  it('records a new debt from the form', async () => {
    api.get.mockResolvedValue(summary);
    api.createItem.mockResolvedValue({ id: 'new' });
    setup();

    fireEvent.click(await screen.findByRole('button', { name: 'Agregar bien o deuda' }));
    const dialog = screen.getByRole('dialog', { name: 'Agregar bien o deuda' });
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Deuda' }));
    fireEvent.change(within(dialog).getByLabelText('Nombre'), { target: { value: 'Tarjeta Visa' } });
    expect(within(dialog).getByLabelText('Categoría')).toHaveValue('tarjeta');
    fireEvent.change(within(dialog).getByLabelText('Moneda'), { target: { value: 'USD' } });
    fireEvent.change(within(dialog).getByLabelText('Monto'), { target: { value: '250.5' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(api.createItem).toHaveBeenCalledWith({
      tipo: 'pasivo', nombre: 'Tarjeta Visa', categoria: 'tarjeta', moneda: 'USD', monto: 250.5, notas: null,
    }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it('does not save without a name or a valid amount', async () => {
    api.get.mockResolvedValue(summary);
    setup();

    fireEvent.click(await screen.findByRole('button', { name: 'Agregar bien o deuda' }));
    const dialog = screen.getByRole('dialog', { name: 'Agregar bien o deuda' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    expect(within(dialog).getByText('Poné un nombre.')).toBeInTheDocument();
    expect(within(dialog).getByText('Poné un monto mayor o igual a cero.')).toBeInTheDocument();
    expect(api.createItem).not.toHaveBeenCalled();
  });

  it('edits a manual asset with its current values', async () => {
    api.get.mockResolvedValue(summary);
    api.updateItem.mockResolvedValue({ id: 'auto-1' });
    setup();

    fireEvent.click(await screen.findByRole('button', { name: 'Editar Auto' }));
    const dialog = screen.getByRole('dialog', { name: 'Editar Auto' });
    expect(within(dialog).getByLabelText('Nombre')).toHaveValue('Auto');
    expect(within(dialog).getByLabelText('Categoría')).toHaveValue('vehiculo');
    fireEvent.change(within(dialog).getByLabelText('Monto'), { target: { value: '5200000' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(api.updateItem).toHaveBeenCalledWith('auto-1', {
      tipo: 'activo', nombre: 'Auto', categoria: 'vehiculo', moneda: 'ARS', monto: 5200000, notas: 'Modelo 2019',
    }));
  });

  it('deletes a manual item after confirming', async () => {
    api.get.mockResolvedValue(summary);
    api.deleteItem.mockResolvedValue(null);
    setup();

    fireEvent.click(await screen.findByRole('button', { name: 'Eliminar Dólares billete' }));
    expect(api.deleteItem).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar' }));

    await waitFor(() => expect(api.deleteItem).toHaveBeenCalledWith('usd-1'));
  });

  it('explains when the summary cannot be loaded', async () => {
    api.get.mockRejectedValue(new Error('boom'));
    setup();

    expect(await screen.findByText('No se pudo cargar tu patrimonio.')).toBeInTheDocument();
  });
});
