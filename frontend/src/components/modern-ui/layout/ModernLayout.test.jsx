import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import ModernLayout from './ModernLayout';

vi.mock('../../../hooks/use-mobile', () => ({ useIsMobile: () => false }));
vi.mock('../common/KanagawaDecorativeImages', () => ({ KanagawaDashboardBackground: () => null }));

describe('ModernLayout', () => {
  afterEach(cleanup);

  it('keeps the app bar above the page so its open menus receive clicks', () => {
    render(
      <ModernLayout currentView="dashboard" onNavigate={vi.fn()}>
        <p>Contenido</p>
      </ModernLayout>,
    );

    // index.css raises .dashboard-content.dashboard-nav over the page wrapper, which comes
    // later in the DOM with the same base z-index (jsdom does not compute stacking).
    const navWrapper = screen.getByRole('navigation').parentElement;
    expect(navWrapper).toHaveClass('dashboard-content', 'dashboard-nav');
    expect(screen.getByRole('main')).not.toHaveClass('dashboard-nav');
  });
});
