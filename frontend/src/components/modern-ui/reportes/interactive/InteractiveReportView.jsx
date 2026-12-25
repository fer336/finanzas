import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import PropTypes from 'prop-types';
import { Download, X } from 'lucide-react';
import { buildSceneModel } from './sceneModel';
import { formatMoney, monthLabel } from '../reportFormat';

/**
 * InteractiveReportView — full-screen 3D preview of one month of the balance report.
 * Income and expense categories stand as bars on a platform that can be rotated,
 * zoomed and touched; the side panel lists the same data as buttons (the accessible
 * way through it) and shows the movements of the chosen category.
 * three.js loads on demand from ./balanceScene.
 */

const CURRENCY_NAMES = { ARS: 'Pesos', USD: 'Dólares' };
const KIND_LABEL = { ingreso: 'Ingresos', gasto: 'Gastos', resultado: 'Resultado' };

function dayLabel(fecha) {
  const [, month, day] = String(fecha || '').split('-');
  return day && month ? `${day}/${month}` : '';
}

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

function CategoryButton({ bar, active, moneda, formatAmount, onChoose }) {
  const tone = bar.kind === 'ingreso' ? 'bg-[var(--success)]' : 'bg-[var(--destructive)]';
  return (
    <li>
      <button
        type="button"
        aria-pressed={active}
        onClick={() => onChoose(bar.id)}
        className={`flex min-h-11 w-full items-center gap-3 rounded-[6px] px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
          active ? 'bg-[var(--primary-surface)] text-foreground' : 'text-foreground hover:bg-[var(--card-hover)]'
        }`}
      >
        <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-sm ${tone}`} />
        <span className="min-w-0 flex-1 truncate">{bar.nombre}</span>
        <span className="shrink-0 font-mono text-[13px] tabular-nums">{formatMoney(bar.total, moneda, formatAmount)}</span>
      </button>
    </li>
  );
}

CategoryButton.propTypes = {
  bar: PropTypes.object.isRequired,
  active: PropTypes.bool,
  moneda: PropTypes.string.isRequired,
  formatAmount: PropTypes.func.isRequired,
  onChoose: PropTypes.func.isRequired,
};

function Detail({ bar, moneda, formatAmount }) {
  const verb = bar.kind === 'ingreso' ? 'Entró' : 'Salió';
  return (
    <section role="region" aria-label={`Detalle de ${bar.nombre}`} className="rounded-[8px] border border-border bg-[var(--surface-elevated)] p-3">
      <p className="text-[13px] text-muted-foreground">{KIND_LABEL[bar.kind]} · {bar.porcentaje.toLocaleString('es-AR', { maximumFractionDigits: 1 })}% del total</p>
      <p className="mt-0.5 text-base font-semibold text-foreground">{bar.nombre}</p>
      <p className="font-mono text-sm tabular-nums text-foreground">{verb} {formatMoney(bar.total, moneda, formatAmount)}</p>
      {bar.movimientos.length > 0 ? (
        <ul aria-label={`Movimientos de ${bar.nombre}`} className="mt-3 space-y-2 border-t border-border pt-3">
          {bar.movimientos.map((m) => (
            <li key={m.id} className="grid grid-cols-[3rem_minmax(0,1fr)_auto] items-baseline gap-2 text-[13px]">
              <span className="font-mono text-muted-foreground">{dayLabel(m.fecha)}</span>
              <span className="min-w-0">
                <span className="block truncate text-foreground">{m.descripcion || 'Sin descripción'}</span>
                {m.convertido_de && (
                  <span className="block text-[12px] text-muted-foreground">
                    Convertido de {formatMoney(m.convertido_de.monto, m.convertido_de.moneda, formatAmount)} a {formatMoney(m.convertido_de.tasa, moneda, formatAmount)}
                  </span>
                )}
              </span>
              <span className="font-mono tabular-nums text-foreground">{formatMoney(m.monto, moneda, formatAmount)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[13px] text-muted-foreground">Sin detalle de movimientos para esta categoría.</p>
      )}
    </section>
  );
}

Detail.propTypes = {
  bar: PropTypes.object.isRequired,
  moneda: PropTypes.string.isRequired,
  formatAmount: PropTypes.func.isRequired,
};

const InteractiveReportView = ({ mes, report, primera = 'ARS', formatAmount, onClose, onExportPdf }) => {
  const monedas = useMemo(() => {
    const list = report?.monedas || [];
    return [...list].sort((a, b) => (a.moneda === primera ? -1 : b.moneda === primera ? 1 : 0));
  }, [report, primera]);
  const [moneda, setMoneda] = useState(monedas[0]?.moneda || primera);
  const resumen = monedas.find((m) => m.moneda === moneda) || monedas[0];
  const model = useMemo(() => buildSceneModel(resumen), [resumen]);

  const [selectedId, setSelectedId] = useState(null);
  const [hover, setHover] = useState(null);
  const [failure, setFailure] = useState(null);
  const stageRef = useRef(null);
  const sceneRef = useRef(null);
  const closeRef = useRef(null);
  const modelRef = useRef(model);
  modelRef.current = model;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const title = `Vista interactiva de ${monthLabel(mes)}`;
  const bars = model.bars;
  const selected = bars.find((b) => b.id === selectedId) || null;
  const hovered = hover && [...bars, model.result].find((b) => b.id === hover.id);

  // Focus the dialog, close on Escape, give focus back on close.
  useEffect(() => {
    const previous = document.activeElement;
    closeRef.current?.focus();
    const onKey = (event) => { if (event.key === 'Escape') onCloseRef.current(); };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);

  // Create the scene once; three.js is fetched only now.
  useEffect(() => {
    let cancelled = false;
    import('./balanceScene')
      .then(({ createBalanceScene, isWebGLAvailable }) => {
        if (cancelled || !stageRef.current) return;
        if (!isWebGLAvailable()) {
          setFailure('Este dispositivo no puede dibujar la vista 3D. Abajo tenés los mismos datos en lista.');
          return;
        }
        sceneRef.current = createBalanceScene(stageRef.current, {
          model: modelRef.current,
          reducedMotion: prefersReducedMotion(),
          onSelect: (id) => setSelectedId(id === 'resultado' ? null : id),
          onHover: setHover,
        });
      })
      .catch(() => {
        if (!cancelled) setFailure('No pude cargar la vista 3D. Probá de nuevo más tarde; abajo tenés los mismos datos en lista.');
      });
    return () => {
      cancelled = true;
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => { sceneRef.current?.select(selectedId); }, [selectedId]);

  // Redraw when the data changes (currency switch or a refetched report).
  const drawnModel = useRef(model);
  useEffect(() => {
    if (drawnModel.current === model) return;
    drawnModel.current = model;
    sceneRef.current?.setModel(model);
  }, [model]);

  const chooseCurrency = (code) => {
    if (code === moneda) return;
    setMoneda(code);
    setSelectedId(null);
    setHover(null);
  };

  const resultado = model.result.total;
  const figures = [
    { label: 'Entró', value: formatMoney(resumen?.total_ingresos, model.moneda, formatAmount, { sign: true }), tone: 'text-[var(--success)]' },
    { label: 'Salió', value: formatMoney(-(resumen?.total_gastos || 0), model.moneda, formatAmount, { sign: true }), tone: 'text-[var(--destructive)]' },
    { label: 'Resultado', value: formatMoney(resultado, model.moneda, formatAmount, { sign: true }), tone: 'text-foreground' },
  ];

  // Portal to <body>: the app shell creates stacking contexts that would put
  // the sticky header and the mobile bottom bar above the dialog.
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[95] flex flex-col bg-background text-foreground">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-b border-border px-4 py-3 md:flex md:px-6">
        <div className="min-w-0 md:flex-1">
          <h2 className="truncate text-lg font-semibold">{monthLabel(mes)}</h2>
          <p className="truncate text-[13px] text-muted-foreground">Vista interactiva del reporte de balance</p>
        </div>
        <div className="col-span-2 row-start-2 flex flex-wrap items-center gap-2 md:order-none md:col-auto md:row-auto">
        {monedas.length > 1 && (
          <div role="group" aria-label="Moneda" className="inline-flex rounded-full border border-border bg-card p-[3px]">
            {monedas.map((m) => (
              <button
                key={m.moneda}
                type="button"
                aria-pressed={m.moneda === moneda}
                onClick={() => chooseCurrency(m.moneda)}
                className={`min-h-9 rounded-full px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  m.moneda === moneda ? 'bg-primary text-primary-foreground' : 'text-foreground hover:bg-secondary'
                }`}
              >
                {CURRENCY_NAMES[m.moneda] || m.moneda}
              </button>
            ))}
          </div>
        )}
        <button
          type="button"
          onClick={() => onExportPdf()}
          className="inline-flex min-h-9 items-center gap-2 rounded-[6px] border border-border bg-secondary px-3 text-sm font-semibold text-secondary-foreground hover:bg-[var(--card-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Download className="h-4 w-4" aria-hidden="true" /> Descargar PDF
        </button>
        </div>
        <button
          ref={closeRef}
          type="button"
          aria-label="Cerrar vista interactiva"
          onClick={onClose}
          className="col-start-2 row-start-1 flex h-10 w-10 items-center justify-center rounded-[6px] border border-border bg-card text-foreground hover:bg-[var(--card-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </header>

      <div className="grid min-h-0 flex-1 grid-rows-[minmax(280px,55dvh)_auto] overflow-y-auto md:grid-cols-[minmax(0,1fr)_360px] md:grid-rows-1 md:overflow-hidden">
        <div className="relative min-h-0 overflow-hidden">
          <div ref={stageRef} className="absolute inset-0" />
          {failure && (
            <p className="absolute inset-x-4 top-4 rounded-[8px] border border-border bg-card p-3 text-sm text-foreground">{failure}</p>
          )}
          {!failure && model.empty && (
            <p className="absolute inset-x-4 top-4 text-sm text-muted-foreground">No hay movimientos en {CURRENCY_NAMES[model.moneda]?.toLowerCase() || model.moneda} este mes.</p>
          )}
          {hovered && (
            <div
              role="tooltip"
              className="pointer-events-none absolute z-10 rounded-[6px] border border-border bg-[var(--popover)] px-2.5 py-1.5 text-[13px] text-foreground shadow-sm"
              style={{ left: Math.min(hover.x + 14, (stageRef.current?.clientWidth || 0) - 180), top: Math.max(hover.y - 44, 8) }}
            >
              <span className="block font-medium">{hovered.nombre}</span>
              <span className="font-mono tabular-nums">{formatMoney(hovered.total, model.moneda, formatAmount, { sign: hovered.kind === 'resultado' })}</span>
            </div>
          )}
          {!failure && !model.empty && (
            <p className="pointer-events-none absolute bottom-3 left-4 right-4 text-[12px] text-muted-foreground">
              Arrastrá para girar, usá la rueda o pellizcá para acercar, y tocá una barra para ver el detalle.
            </p>
          )}
        </div>

        <aside aria-label={`Datos de ${monthLabel(mes)} en ${model.moneda}`} className="min-h-0 space-y-4 border-t border-border p-4 md:overflow-y-auto md:border-l md:border-t-0">
          <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 rounded-[8px] border border-border bg-card px-3 py-2.5 text-sm">
            {figures.map((f) => (
              <Fragment key={f.label}>
                <dt className="text-muted-foreground">{f.label}</dt>
                <dd className={`m-0 text-right font-mono font-semibold tabular-nums ${f.tone}`}>{f.value}</dd>
              </Fragment>
            ))}
          </dl>

          {['ingreso', 'gasto'].map((kind) => {
            const rows = bars.filter((b) => b.kind === kind);
            if (rows.length === 0) return null;
            return (
              <div key={kind}>
                <h3 className="mb-1 text-[13px] font-semibold text-muted-foreground">{KIND_LABEL[kind]}</h3>
                <ul aria-label={`${KIND_LABEL[kind]} por categoría`} className="space-y-0.5">
                  {rows.map((bar) => (
                    <CategoryButton
                      key={bar.id}
                      bar={bar}
                      active={bar.id === selectedId}
                      moneda={model.moneda}
                      formatAmount={formatAmount}
                      onChoose={(id) => setSelectedId(id === selectedId ? null : id)}
                    />
                  ))}
                </ul>
              </div>
            );
          })}

          {selected && <Detail bar={selected} moneda={model.moneda} formatAmount={formatAmount} />}
        </aside>
      </div>
    </div>,
    document.body,
  );
};

InteractiveReportView.propTypes = {
  mes: PropTypes.string.isRequired,
  report: PropTypes.shape({ monedas: PropTypes.array }).isRequired,
  primera: PropTypes.string,
  formatAmount: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
  onExportPdf: PropTypes.func.isRequired,
};

export default InteractiveReportView;
