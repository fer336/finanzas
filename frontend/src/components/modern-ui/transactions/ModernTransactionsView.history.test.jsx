import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ModernTransactionsView from './ModernTransactionsView';
import {
  useBalanceNeto, useCambiosMoneda, useCreateCambioMoneda, useDeleteCambioMoneda, useTransactionYears, useTransactionsOfYear,
} from '../../../hooks/useFinancialData';

vi.mock('../../../hooks/useRefresh', () => ({ useRefresh: () => ({ refresh: vi.fn(), isRefreshing: false }) }));
vi.mock('../../../hooks/use-mobile', () => ({ useIsMobile: () => false }));
vi.mock('../../../hooks/useFinancialData', () => ({
  QUERY_KEYS: { transactions: 'transactions', dashboardStats: 'dashboardStats' },
  useBalanceNeto: vi.fn(),
  useTransactionsOfYear: vi.fn(),
  useTransactionYears: vi.fn(),
  useCambiosMoneda: vi.fn(),
  useCreateCambioMoneda: vi.fn(),
  useDeleteCambioMoneda: vi.fn(),
}));
vi.mock('../../../contexts/AmountVisibilityContext', () => ({
  useAmountVisibility: () => ({
    isAmountVisible: true,
    toggleAmountVisibility: vi.fn(),
    formatAmount: (v, o = {}) => `${o.currency === false ? '' : '$'}${Number(v).toLocaleString('es-AR')}`,
  }),
}));

const tx = (id, fecha, descripcion, extra = {}) => ({ id, fecha_transaccion: fecha, descripcion, tipo: 'gasto', monto: -100, moneda: 'ARS', ...extra });
const byYear = {
  2024: [tx(1, '2024-03-10', 'Alquiler 2024'), tx(2, '2024-11-20', 'Luz 2024'), tx(9, '2024-11-21', 'Cuota tarjeta', { es_credito: true })],
  2026: [tx(3, '2026-12-28', 'Cena 2026')],
  2027: [tx(4, '2027-01-02', 'Pan 2027')],
};
const row = (name) => screen.queryByRole('button', { name: `Ver detalle de ${name}` });
const createMutate = vi.fn();
const deleteMutate = vi.fn();

describe('ModernTransactionsView history and exchanges', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2027, 0, 2, 12));
    const store = new Map();
    vi.stubGlobal('localStorage', { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) });
    useBalanceNeto.mockReturnValue({ data: { balance_neto: 0 } });
    useTransactionsOfYear.mockImplementation((year) => ({ data: byYear[year] || [] }));
    useTransactionYears.mockReturnValue({ data: [2027, 2026, 2024] });
    useCambiosMoneda.mockReturnValue({ data: [] });
    useCreateCambioMoneda.mockReturnValue({ mutate: createMutate, reset: vi.fn() });
    useDeleteCambioMoneda.mockReturnValue({ mutate: deleteMutate });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('shows a whole past year, beyond the movements already loaded', () => {
    const scopes = [];
    const listen = (e) => scopes.push(e.detail);
    window.addEventListener('headerScope:changed', listen);
    render(<ModernTransactionsView transactions={byYear[2027]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Acumulado' }));
    const year = screen.getByLabelText('Año');
    expect(within(year).getAllByRole('option').map((o) => o.textContent)).toEqual(['2027', '2026', '2024']);

    fireEvent.change(year, { target: { value: '2024' } });

    expect(row('Alquiler 2024')).toBeInTheDocument();
    expect(row('Luz 2024')).toBeInTheDocument();
    expect(row('Cuota tarjeta')).not.toBeInTheDocument();
    expect(row('Pan 2027')).not.toBeInTheDocument();
    expect(screen.getByText('Acumulado 2024')).toBeInTheDocument();
    expect(useBalanceNeto).toHaveBeenLastCalledWith('2024-12', 'USD');
    expect(scopes.at(-1)).toEqual({ mode: 'accumulated', months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], year: 2024 });
    window.removeEventListener('headerScope:changed', listen);
  });

  it('keeps the month when changing year, without going into the future', () => {
    render(<ModernTransactionsView transactions={byYear[2027]} />);
    fireEvent.click(screen.getByTitle('Mes anterior'));
    expect(screen.getByLabelText('Año')).toHaveValue('2026');
    expect(row('Cena 2026')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Año'), { target: { value: '2024' } });
    expect(screen.getByText('Período 2024-12')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Año'), { target: { value: '2027' } });
    expect(screen.getByText('Período 2027-01')).toBeInTheDocument();
  });

  it('ignores the day and week ranges in a past period', () => {
    localStorage.setItem('tx_range', 'day');
    render(<ModernTransactionsView transactions={byYear[2027]} />);
    expect(row('Pan 2027')).toBeInTheDocument();
    fireEvent.click(screen.getByTitle('Mes anterior'));
    expect(row('Cena 2026')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Semana' })).not.toBeInTheDocument();
  });

  it('records an exchange with both amounts and shows its rate', () => {
    render(<ModernTransactionsView transactions={[]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar moneda' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar cambio' }));
    expect(within(dialog).getByText('Poné cuánto entregaste.')).toBeInTheDocument();
    expect(createMutate).not.toHaveBeenCalled();

    fireEvent.change(within(dialog).getByLabelText('Entregaste: monto'), { target: { value: '200' } });
    fireEvent.change(within(dialog).getByLabelText('Recibiste: monto'), { target: { value: '340000' } });
    expect(within(dialog).getByText('1 USD = ARS 1.700')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar cambio' }));

    expect(createMutate.mock.calls[0][0]).toEqual({
      fecha: '2027-01-02', moneda_origen: 'USD', monto_origen: 200, moneda_destino: 'ARS', monto_destino: 340000, notas: null,
    });
  });

  it('lists the exchanges of the period and deletes one after confirming', () => {
    const cambio = (id, fecha) => ({ id, fecha, moneda_origen: 'USD', monto_origen: 200, moneda_destino: 'ARS', monto_destino: 340000, notas: null });
    useCambiosMoneda.mockReturnValue({ data: [cambio('a', '2027-01-02'), cambio('b', '2027-02-02')] });
    render(<ModernTransactionsView transactions={[]} />);
    const list = screen.getByRole('region', { name: 'Cambios de moneda' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(within(list).getByText('02/01 · 1 USD = ARS 1.700')).toBeInTheDocument();
    fireEvent.click(within(list).getByRole('button', { name: 'Eliminar cambio de USD 200 a ARS 340.000' }));
    expect(deleteMutate).not.toHaveBeenCalled();
    fireEvent.click(within(list).getByRole('button', { name: 'Eliminar cambio' }));
    expect(deleteMutate).toHaveBeenCalledWith('a');
  });
});
