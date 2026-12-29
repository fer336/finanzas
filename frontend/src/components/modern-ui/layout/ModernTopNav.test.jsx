import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import ModernTopNav from './ModernTopNav';

function setup(props = {}) {
  const onNavigate = vi.fn();
  const onSearch = vi.fn();
  render(<ModernTopNav currentView="dashboard" onNavigate={onNavigate} onSearch={onSearch} {...props} />);
  return { onNavigate, onSearch };
}

describe('ModernTopNav', () => {
  afterEach(cleanup);

  it('groups Inversiones and Ajustes under "Más" for narrower screens', () => {
    const { onNavigate } = setup();
    const more = screen.getByRole('button', { name: 'Más secciones' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(more);
    const menu = screen.getByRole('group', { name: 'Más secciones' });
    fireEvent.click(within(menu).getByRole('button', { name: 'Ajustes' }));
    expect(onNavigate).toHaveBeenCalledWith('ajustes');
    expect(screen.queryByRole('group', { name: 'Más secciones' })).not.toBeInTheDocument();
  });

  it('opens Patrimonio from "Más"', () => {
    const { onNavigate } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Más secciones' }));
    const menu = screen.getByRole('group', { name: 'Más secciones' });
    fireEvent.click(within(menu).getByRole('button', { name: 'Patrimonio' }));
    expect(onNavigate).toHaveBeenCalledWith('patrimonio');
  });

  it('marks "Más" as current when one of its sections is open', () => {
    setup({ currentView: 'inversiones' });
    expect(screen.getByRole('button', { name: 'Más secciones' })).toHaveAttribute('aria-current', 'page');
  });

  it('closes the "Más" menu with Escape', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Más secciones' }));
    fireEvent.keyDown(screen.getByRole('group', { name: 'Más secciones' }), { key: 'Escape' });
    expect(screen.queryByRole('group', { name: 'Más secciones' })).not.toBeInTheDocument();
  });

  it('opens the compact search from its icon and keeps searching', () => {
    const { onSearch } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    const inputs = screen.getAllByRole('textbox', { name: 'Buscar movimientos' });
    const compact = inputs[inputs.length - 1];
    expect(compact).toHaveFocus();
    fireEvent.change(compact, { target: { value: 'super' } });
    expect(onSearch).toHaveBeenCalledWith('super');
  });

  it('keeps every section reachable directly on wide screens', () => {
    const { onNavigate } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Reportes' }));
    expect(onNavigate).toHaveBeenCalledWith('reportes');
    fireEvent.click(screen.getByRole('button', { name: 'Inversiones' }));
    expect(onNavigate).toHaveBeenCalledWith('inversiones');
  });
});
