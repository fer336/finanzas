import { useCallback, useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { Search, LogOut, Eye, EyeOff, Sun, Moon, ChevronDown } from 'lucide-react';
import Home from 'reicon-react/icons/Home';
import ArrowSwapHorizontal2 from 'reicon-react/icons/ArrowSwapHorizontal2';
import Calendar from 'reicon-react/icons/Calendar';
import Target from 'reicon-react/icons/Target';
import TrendUp2 from 'reicon-react/icons/TrendUp2';
import Settings from 'reicon-react/icons/Settings';
import Chart2 from 'reicon-react/icons/Chart2';
import Bank from 'reicon-react/icons/Bank';

/**
 * ModernTopNav — barra de navegación superior del tema "Kanagawa".
 * Reemplaza ModernSidebar + ModernHeader en desktop (ver DESIGN.md /
 * design_handoff_rediseno_papel/README.md sección "1. Barra de
 * navegación superior").
 *
 * Los 6 ítems de nav son la consolidación de las 9+ vistas actuales
 * (ver README.md "Mapa de migración"). "Inversiones" y "Ajustes" apuntan a
 * sus containers reales con sub-secciones internas (ModernInversionesView /
 * ModernAjustesView).
 */
const NAV_ITEMS = [
  { id: 'inicio', label: 'Inicio', view: 'dashboard', matches: ['dashboard'], Icon: Home },
  {
    id: 'movimientos',
    label: 'Movimientos',
    view: 'transactions-full',
    matches: ['transactions', 'transactions-full'],
    Icon: ArrowSwapHorizontal2,
  },
  {
    id: 'vencimientos',
    label: 'Vencimientos',
    view: 'pending-payments-full',
    matches: ['pending-payments', 'pending-payments-full'],
    showBadge: true,
    Icon: Calendar,
  },
  {
    id: 'objetivos',
    label: 'Objetivos',
    view: 'objetivos-full',
    matches: ['objetivos-full'],
    Icon: Target,
  },
  {
    id: 'reportes',
    label: 'Reportes',
    view: 'reportes',
    matches: ['reportes'],
    Icon: Chart2,
  },
  {
    id: 'patrimonio',
    label: 'Patrimonio',
    view: 'patrimonio',
    matches: ['patrimonio'],
    Icon: Bank,
    secondary: true,
  },
  {
    id: 'inversiones',
    label: 'Inversiones',
    view: 'inversiones',
    // Se conservan los ids viejos por si algo interno todavía navega directo
    // a esas vistas puntuales — la pill sigue marcándose activa en esos casos.
    matches: ['inversiones', 'cedears', 'dollar', 'currency-management', 'monedas-full'],
    Icon: TrendUp2,
    secondary: true,
  },
  {
    id: 'ajustes',
    label: 'Ajustes',
    view: 'ajustes',
    Icon: Settings,
    secondary: true,
    // Se conservan los ids viejos por compatibilidad — si algo interno
    // todavía navega directo a esas vistas puntuales, la pill de Ajustes
    // sigue marcándose activa en esos casos.
    matches: [
      'ajustes',
      'categories',
      'categories-full',
      'payment-methods',
      'payment-methods-full',
      'settings',
      'presupuestos-full',
      'budgets',
    ],
  },
];

// Below 1600px the bar cannot hold every pill plus search and actions: the
// secondary sections move to "Más" and the search collapses to an icon.
// Tailwind only generates classes it finds written out in full, so the
// breakpoint variants below are spelled literally, never built from a variable.
const SECONDARY_ITEMS = NAV_ITEMS.filter((item) => item.secondary);

function useDismiss(open, ref, close) {
  useEffect(() => {
    if (!open) return undefined;
    const handler = (event) => {
      if (ref.current && !ref.current.contains(event.target)) close();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open, ref, close]);
}

const ModernTopNav = ({
  currentView,
  onNavigate,
  pendingPaymentsCount = 0,
  onNewTransaction,
  onSearch,
  user,
  onLogout,
  amountsVisible = true,
  onToggleAmountVisibility,
  isDarkMode = false,
  onToggleTheme,
}) => {
  const [searchValue, setSearchValue] = useState('');
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const userMenuRef = useRef(null);
  const moreRef = useRef(null);
  const searchRef = useRef(null);
  const compactSearchRef = useRef(null);
  const closeUserMenu = useCallback(() => setShowUserMenu(false), []);
  const closeMore = useCallback(() => setShowMore(false), []);
  const closeSearch = useCallback(() => setSearchOpen(false), []);
  useDismiss(showUserMenu, userMenuRef, closeUserMenu);
  useDismiss(showMore, moreRef, closeMore);
  useDismiss(searchOpen && !searchValue, searchRef, closeSearch);

  useEffect(() => {
    if (searchOpen) compactSearchRef.current?.focus();
  }, [searchOpen]);

  const navigate = (view) => {
    setShowMore(false);
    onNavigate && onNavigate(view);
  };
  const moreActive = SECONDARY_ITEMS.some((item) => item.matches.includes(currentView));

  const handleSearchChange = (event) => {
    const value = event.target.value;
    setSearchValue(value);
    onSearch && onSearch(value);
  };

  const handleLogout = () => {
    setShowUserMenu(false);
    onLogout && onLogout();
  };

  const amountVisibilityLabel = amountsVisible ? 'Ocultar montos' : 'Mostrar montos';
  const themeToggleLabel = isDarkMode ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro';
  const accountMenuLabel = showUserMenu ? 'Cerrar menú de cuenta' : 'Abrir menú de cuenta';

  return (
    <nav
      className={`kanagawa-card kanagawa-app-bar flex items-center gap-4 px-5 py-[14px] min-[1600px]:gap-[26px] min-[1600px]:px-[34px]`}
    >
      {/* Wordmark */}
      <button
        type="button"
        onClick={() => onNavigate && onNavigate('dashboard')}
        className="shrink-0 font-serif text-[20px] font-bold text-foreground kanagawa-interactive rounded-sm px-1"
      >
        Finance<span className="text-destructive">.</span>
      </button>

      {/* Nav pills */}
      <div className="flex min-w-0 items-center gap-1 text-[13.5px]">
        {NAV_ITEMS.map((item) => {
          const isActive = item.matches.includes(currentView);
          const Icon = item.Icon;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => navigate(item.view)}
              className={`${item.secondary ? 'hidden min-[1600px]:flex' : 'flex'} shrink-0 items-center gap-1.5 rounded-full px-3.5 py-[7px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                isActive
                  ? 'bg-primary font-semibold text-primary-foreground'
                  : 'text-secondary-foreground hover:bg-card-hover dark:text-muted-foreground'
              }`}
            >
              {Icon && (
                <Icon
                  size={16}
                  color={isActive ? 'var(--primary-foreground)' : 'var(--muted-foreground)'}
                />
              )}
              {item.label}
              {item.showBadge && pendingPaymentsCount > 0 && (
                <span className="rounded-full bg-accent px-[6px] py-[1px] font-mono text-[10px] font-semibold text-accent-foreground">
                  {pendingPaymentsCount}
                </span>
              )}
            </button>
          );
        })}

        <div className="relative min-[1600px]:hidden" ref={moreRef}>
          <button
            type="button"
            aria-label="Más secciones"
            aria-expanded={showMore}
            aria-current={moreActive ? 'page' : undefined}
            onClick={() => setShowMore((v) => !v)}
            className={`flex shrink-0 items-center gap-1 rounded-full px-3.5 py-[7px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              moreActive
                ? 'bg-primary font-semibold text-primary-foreground'
                : 'text-secondary-foreground hover:bg-card-hover dark:text-muted-foreground'
            }`}
          >
            Más
            <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-150 motion-reduce:transition-none ${showMore ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
          {showMore && (
            <div
              role="group"
              aria-label="Más secciones"
              onKeyDown={(event) => { if (event.key === 'Escape') setShowMore(false); }}
              className="kanagawa-card absolute left-0 top-full z-40 mt-2 flex w-52 flex-col overflow-hidden rounded-md py-1"
            >
              {SECONDARY_ITEMS.map((item) => {
                const isActive = item.matches.includes(currentView);
                const Icon = item.Icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => navigate(item.view)}
                    className={`flex items-center gap-2.5 px-4 py-2.5 text-left text-[13.5px] transition-colors duration-150 hover:bg-card-hover focus-visible:bg-card-hover focus-visible:outline-none ${
                      isActive ? 'font-semibold text-foreground' : 'text-secondary-foreground'
                    }`}
                  >
                    <Icon size={16} color="var(--muted-foreground)" />
                    {item.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right side: buscar + acción primaria + utilidades */}
      <div className="ml-auto flex shrink-0 items-center gap-2.5">
        <div className="relative hidden min-[1600px]:block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            aria-label="Buscar movimientos"
            value={searchValue}
            onChange={handleSearchChange}
            placeholder="Buscar…"
            className="w-48 rounded-sm border border-border bg-secondary py-[7px] pl-9 pr-3 font-mono text-[12px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <div className="relative min-[1600px]:hidden" ref={searchRef}>
          {searchOpen || searchValue ? (
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                ref={compactSearchRef}
                type="text"
                aria-label="Buscar movimientos"
                value={searchValue}
                onChange={handleSearchChange}
                onKeyDown={(event) => { if (event.key === 'Escape') setSearchOpen(false); }}
                placeholder="Buscar…"
                className="w-40 rounded-sm border border-border bg-secondary py-[7px] pl-9 pr-3 font-mono text-[12px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
          ) : (
            <button
              type="button"
              aria-label="Buscar"
              title="Buscar"
              onClick={() => setSearchOpen(true)}
              className="kanagawa-interactive rounded-sm border border-border bg-secondary p-2 text-muted-foreground hover:bg-card-hover hover:text-foreground"
            >
              <Search className="h-4 w-4" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onNewTransaction}
          className="kanagawa-button-primary shrink-0 whitespace-nowrap px-[15px] py-[8px] text-[13px] font-semibold transition-colors duration-150"
        >
          + Nuevo
        </button>

        {/* Deviation from hi-fi spec: el mockup de nav no incluye estos
            botones, pero se mantienen para no perder funcionalidad existente
            (ocultar montos, agente IA y cierre de sesión) hasta que Ajustes
            tenga su propio entry point real. */}
        {onToggleAmountVisibility && (
          <button
            type="button"
            onClick={onToggleAmountVisibility}
            aria-label={amountVisibilityLabel}
            title={amountVisibilityLabel}
            className="kanagawa-interactive rounded-sm border border-border bg-secondary p-2 text-muted-foreground hover:bg-card-hover hover:text-foreground"
          >
            {amountsVisible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
          </button>
        )}

        {onToggleTheme && (
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={themeToggleLabel}
            title={themeToggleLabel}
            className="kanagawa-interactive rounded-sm border border-border bg-secondary p-2 text-muted-foreground hover:bg-card-hover hover:text-foreground"
          >
            {isDarkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        )}

        {user && (
          <div className="relative" ref={userMenuRef}>
            <button
              type="button"
              onClick={() => setShowUserMenu((prev) => !prev)}
              aria-label={accountMenuLabel}
              title={accountMenuLabel}
              aria-expanded={showUserMenu}
              aria-haspopup="menu"
              className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full border border-border bg-secondary text-[12px] font-semibold text-foreground"
            >
              {user.picture ? (
                <img
                  src={user.picture}
                  alt={user.full_name || user.name || 'Usuario'}
                  className="h-full w-full object-cover"
                />
              ) : (
                (user.full_name || user.name || 'U').charAt(0).toUpperCase()
              )}
            </button>

            {showUserMenu && (
              <div className="kanagawa-card absolute right-0 top-full z-40 mt-2 w-56 overflow-hidden rounded-md">
                <div className="border-b border-border px-4 py-3">
                  <p className="truncate text-[13.5px] font-medium text-foreground">
                    {user.full_name || user.name || 'Usuario'}
                  </p>
                  <p className="truncate text-[12px] text-muted-foreground">{user.email || ''}</p>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex w-full items-center gap-2.5 px-4 py-2.5 text-[13.5px] text-destructive transition-colors duration-150 hover:bg-card-hover"
                >
                  <LogOut className="h-4 w-4" />
                  Cerrar sesión
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </nav>
  );
};

ModernTopNav.propTypes = {
  currentView: PropTypes.string.isRequired,
  onNavigate: PropTypes.func.isRequired,
  pendingPaymentsCount: PropTypes.number,
  onNewTransaction: PropTypes.func,
  onSearch: PropTypes.func,
  user: PropTypes.object,
  onLogout: PropTypes.func,
  amountsVisible: PropTypes.bool,
  onToggleAmountVisibility: PropTypes.func,
  isDarkMode: PropTypes.bool,
  onToggleTheme: PropTypes.func,
};

export default ModernTopNav;
