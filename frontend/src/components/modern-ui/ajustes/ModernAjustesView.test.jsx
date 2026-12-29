import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import ModernAjustesView from './ModernAjustesView';
import apiServices from '../../../services/api';

vi.mock('../../../hooks/use-mobile', () => ({ useIsMobile: () => true }));
vi.mock('../categories/ModernCategoriesView', () => ({ default: () => null }));
vi.mock('../payment-methods/ModernPaymentMethodsView', () => ({ default: () => null }));
vi.mock('../../../services/api', () => ({
  default: { apiKeysApi: { list: vi.fn(), create: vi.fn(), revoke: vi.fn() } },
}));

const api = apiServices.apiKeysApi;
const activeKey = {
  id: 'k1', nombre: 'Agente', key_prefix: 'fk_live_ab12', creado_en: '2026-12-01T10:00:00Z',
  ultimo_uso: null, revocado_en: null,
};

afterEach(() => { cleanup(); vi.clearAllMocks(); vi.restoreAllMocks(); localStorage.clear(); });

describe('ModernAjustesView API keys', () => {
  it('fits the key list on a phone instead of forcing a desktop-wide table', async () => {
    api.list.mockResolvedValue([]);
    render(<ModernAjustesView />);

    const table = (await screen.findByText('Sin API keys creadas.')).closest('table');
    // Only from the sm breakpoint up, where the date columns are shown, does it need 640px.
    expect(table.className.split(/\s+/)).toContain('sm:min-w-[640px]');
    expect(table.className.split(/\s+/)).not.toContain('min-w-[640px]');
  });

  it('lets you revoke a key without hovering, as on a touch screen', async () => {
    api.list.mockResolvedValue([activeKey]);
    api.revoke.mockResolvedValue(null);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<ModernAjustesView />);

    const revoke = await screen.findByRole('button', { name: 'Revocar API key Agente' });
    // The prefix column is desktop-only; on a phone the prefix goes under the name.
    expect(screen.getByRole('columnheader', { name: 'Prefijo' }).className.split(/\s+/)).toContain('hidden');
    expect(screen.getAllByText('fk_live_ab12…')).toHaveLength(2);
    expect(revoke.className.split(/\s+/)).not.toContain('opacity-0');
    fireEvent.click(revoke);

    await waitFor(() => expect(api.revoke).toHaveBeenCalledWith('k1'));
  });
});
