import { Fragment, useState } from 'react';
import PropTypes from 'prop-types';
import { ChevronDown, ChevronLeft, ChevronRight, Download, Eye, Lock, Unlock } from 'lucide-react';
import { useAmountVisibility } from '../../../contexts/AmountVisibilityContext';
import BalanceReportViewer from './BalanceReportViewer';
import { BalanceWaterfall, EvolutionChart, ExpenseSplitBar } from './ReportCharts';
import { CategoryLedger, CurrencyPanel } from './ReportSections';
import {
  formatMoney, monthLabel, monthName, percentChange, percentLabel, shiftMonth, signedPercent,
} from './reportFormat';
import './reportes.css';

/**
 * MonthlyReportView — presentational monthly report, read month by month.
 * A panel per currency leads (result, income, expenses, savings and balance, pesos
 * and dollars side by side); then, per currency with movements, the balance
 * waterfall and the expense split; then the income and expense ledgers, where every
 * category expands to its movements; then payment methods, due payments and the
 * month-by-month chart. "Ver reporte" opens the printable balance on screen
 * (BalanceReportViewer), with its PDF download.
 * Data and actions come from the container (ModernReportesView).
 */

const buttonBase =
  'inline-flex items-center justify-center gap-2 rounded-[6px] px-[15px] py-2 text-sm font-semibold transition-[background-color,border-color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-60 motion-safe:hover:-translate-y-px motion-safe:disabled:hover:translate-y-0';
const primaryButton = `${buttonBase} border border-[var(--primary-active)] bg-primary text-primary-foreground hover:bg-[var(--primary-hover)] active:bg-[var(--primary-active)]`;
const secondaryButton = `${buttonBase} border border-border bg-secondary text-secondary-foreground hover:bg-[var(--card-hover)]`;

function MonthStepper({ mes, onChangeMonth, isMobile }) {
  const stepClass =
    'flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] border border-border bg-card text-muted-foreground transition-colors duration-150 hover:bg-[var(--card-hover)] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
  return (
    <div className="flex items-center gap-3">
      <button type="button" className={stepClass} aria-label="Mes anterior" onClick={() => onChangeMonth(shiftMonth(mes, -1))}>
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
      </button>
      <h1 className={`min-w-0 font-serif font-bold leading-none text-foreground ${isMobile ? 'text-[26px]' : 'text-[42px]'}`}>
        {monthLabel(mes)}
      </h1>
      <button type="button" className={stepClass} aria-label="Mes siguiente" onClick={() => onChangeMonth(shiftMonth(mes, 1))}>
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

function EstadoPill({ estado }) {
  const cerrado = estado === 'cerrado';
  const Icon = cerrado ? Lock : Unlock;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-[3px] text-[12.5px] font-medium ${
        cerrado ? 'border-[var(--border-strong)] text-foreground' : 'border-border text-muted-foreground'
      }`}
    >
      <Icon className="h-3 w-3" aria-hidden="true" />
      {cerrado ? 'Mes cerrado' : 'Mes abierto'}
    </span>
  );
}

const headClass = 'py-2 text-[12.5px] font-medium text-muted-foreground';

function ChangeCell({ row, compare }) {
  if (!compare || row.total_mes_anterior === undefined) return null;
  const cambio = percentChange(row.total, row.total_mes_anterior);
  return (
    <td className="whitespace-nowrap py-2 pl-3 text-right font-mono text-[12.5px] tabular-nums text-muted-foreground">
      {cambio === null ? 'Nuevo' : signedPercent(cambio)}
    </td>
  );
}

function shortDate(fecha) {
  const [, mm, dd] = String(fecha || '').split('-');
  return dd && mm ? `${dd}/${mm}` : '';
}

const EXPENSE_DETAIL = { button: (n) => `${n}: ver en qué se gastó`, list: (n) => `Gastos de ${n}` };

function BreakdownTable({ title, rows, moneda, formatAmount, emptyText, compare = false, isMobile, detail = EXPENSE_DETAIL }) {
  const hasCompare = compare && rows.some((r) => r.total_mes_anterior !== undefined);
  const columns = 2 + (isMobile ? 0 : 1) + (hasCompare ? 1 : 0);
  const [expanded, setExpanded] = useState(() => new Set());
  const toggle = (key) => setExpanded((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  return (
    <div className="min-w-0">
      <table aria-label={title} className="w-full border-collapse text-sm">
        <caption className="mb-1 text-left text-[15px] font-semibold text-foreground">{title}</caption>
        <thead>
          <tr>
            <th scope="col" className={`${headClass} pr-3 text-left`}>Concepto</th>
            <th scope="col" className={`${headClass} pr-3 text-right`}>Monto</th>
            {!isMobile && <th scope="col" className={`${headClass} text-right`}>Del total</th>}
            {hasCompare && (
              <th scope="col" className={`${headClass} whitespace-nowrap pl-3 text-right`}>
                {isMobile ? 'Cambio' : 'Contra mes anterior'}
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr><td colSpan={columns} className="py-3 text-[13.5px] italic text-muted-foreground">{emptyText}</td></tr>
          )}
          {rows.map((r) => {
            const key = r.id ?? r.nombre;
            // Rows from months closed before the detail existed have no movements.
            const movimientos = Array.isArray(r.movimientos) ? r.movimientos : [];
            const canExpand = movimientos.length > 0;
            const isOpen = canExpand && expanded.has(key);
            const detailId = `detalle-${title}-${key}`.replace(/\s+/g, '-');
            const label = (
              <span className="flex items-center gap-2 text-foreground">
                <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: r.color || 'var(--muted-foreground)' }} />
                {r.nombre}
                {canExpand && (
                  <ChevronDown aria-hidden="true" className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`} />
                )}
              </span>
            );
            return (
              <Fragment key={key}>
                <tr className="border-t border-[var(--divider)]">
                  <td className="py-2 pr-3">
                    {canExpand ? (
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        aria-controls={isOpen ? detailId : undefined}
                        aria-label={detail.button(r.nombre)}
                        onClick={() => toggle(key)}
                        className="-mx-1 rounded px-1 text-left hover:bg-[var(--card-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {label}
                      </button>
                    ) : label}
                  </td>
                  <td className="whitespace-nowrap py-2 pr-3 text-right font-mono tabular-nums text-foreground">{formatMoney(r.total, moneda, formatAmount)}</td>
                  {!isMobile && <td className="py-2 text-right font-mono tabular-nums text-muted-foreground">{percentLabel(r.porcentaje)}</td>}
                  {hasCompare && <ChangeCell row={r} compare />}
                </tr>
                {isOpen && (
                  <tr id={detailId}>
                    <td colSpan={columns} className="pb-3 pl-5 pr-3">
                      <ul aria-label={detail.list(r.nombre)} className="flex flex-col gap-1 text-[13px]">
                        {movimientos.map((m) => (
                          <li key={m.id} className="flex items-baseline gap-3 text-muted-foreground">
                            <span className="w-11 shrink-0 font-mono tabular-nums">{shortDate(m.fecha)}</span>
                            <span className="min-w-0 flex-1 text-foreground">
                              <span className="block truncate">{m.descripcion}</span>
                              {m.convertido_de && (
                                <span className="block text-[12px] text-muted-foreground">
                                  Convertido de {formatMoney(m.convertido_de.monto, m.convertido_de.moneda, formatAmount)} a {formatMoney(m.convertido_de.tasa, moneda, formatAmount)}
                                </span>
                              )}
                            </span>
                            <span className="whitespace-nowrap font-mono tabular-nums text-foreground">{formatMoney(m.monto, moneda, formatAmount)}</span>
                          </li>
                        ))}
                      </ul>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function DueTable({ resumen, formatAmount, isMobile }) {
  const rows = resumen.vencimientos || [];
  return (
    <table aria-label="Vencimientos del mes" className="w-full border-collapse text-sm">
      <caption className="mb-1 text-left text-[15px] font-semibold text-foreground">Vencimientos del mes</caption>
      <thead>
        <tr>
          <th scope="col" className={`${headClass} pr-3 text-left`}>Vencimiento</th>
          {!isMobile && <th scope="col" className={`${headClass} pr-3 text-left`}>Fecha</th>}
          <th scope="col" className={`${headClass} pr-3 text-right`}>Monto</th>
          <th scope="col" className={`${headClass} text-right`}>Estado</th>
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 && (
          <tr><td colSpan={isMobile ? 3 : 4} className="py-3 text-[13.5px] italic text-muted-foreground">Sin vencimientos en {resumen.moneda} este mes.</td></tr>
        )}
        {rows.map((v) => {
          const pagado = v.estado === 'pagado';
          const fecha = v.fecha_vencimiento.split('-').reverse().join('/');
          return (
            <tr key={v.id} className="border-t border-[var(--divider)]">
              <td className="py-2 pr-3 text-foreground">
                {v.nombre}
                {isMobile && <span className="block font-mono text-[11.5px] text-muted-foreground">{fecha}</span>}
              </td>
              {!isMobile && <td className="py-2 pr-3 font-mono text-[12.5px] text-muted-foreground">{fecha}</td>}
              <td className="whitespace-nowrap py-2 pr-3 text-right font-mono tabular-nums text-foreground">{formatMoney(v.monto, resumen.moneda, formatAmount)}</td>
              <td className="py-2 text-right">
                <span className={`rounded-full border px-2 py-[3px] text-[12px] font-medium ${pagado ? 'border-[var(--paid-text)] text-[var(--paid-text)]' : 'border-[var(--pending-border)] text-[var(--pending-text)] dark:text-[var(--accent-foreground)]'}`}>
                  {pagado ? 'Pagado' : 'Pendiente'}
                </span>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function CloseConfirmPanel({ mes, monedas, formatAmount, onConfirm, onCancel, busy }) {
  const [acumular, setAcumular] = useState(false);
  const siguiente = monthLabel(shiftMonth(mes, 1));
  const sobrantes = monedas.filter((r) => r.saldo_final > 0);
  const opciones = [
    { value: false, label: 'Empezar de 0', detail: `${siguiente} arranca sin saldo.` },
    {
      value: true,
      label: 'Acumular lo que sobró',
      detail: sobrantes.length
        ? `${siguiente} arranca con ${sobrantes.map((r) => formatMoney(r.saldo_final, r.moneda, formatAmount)).join(' y ')}.`
        : 'No quedó saldo a favor para acumular.',
    },
  ];
  return (
    <section
      role="region"
      aria-label={`Confirmar cierre de ${monthLabel(mes)}`}
      className="rounded-[10px] border border-[var(--border-strong)] bg-[var(--surface-violet)] p-4 text-sm text-foreground"
    >
      <p className="font-semibold">Al cerrar {monthLabel(mes)}:</p>
      <ul className="mt-2 space-y-1">
        {monedas.map((r) => (
          <li key={r.moneda}>
            El saldo final <span className="font-mono font-semibold">{formatMoney(r.saldo_final, r.moneda, formatAmount)}</span> queda guardado.
          </li>
        ))}
        <li>No vas a poder cargar, editar ni borrar movimientos de este mes ni de los anteriores hasta reabrirlo.</li>
      </ul>
      <fieldset className="mt-4" disabled={busy}>
        <legend className="font-semibold">¿Cómo empieza {siguiente}?</legend>
        <div className="mt-2 space-y-2">
          {opciones.map(({ value, label, detail }) => {
            const sinSobrante = value && sobrantes.length === 0;
            return (
              <label key={label} className={`flex items-start gap-2.5 ${sinSobrante ? 'opacity-60' : 'cursor-pointer'}`}>
                <input
                  type="radio"
                  name="inicio-mes-siguiente"
                  className="mt-1 border-border text-primary focus:ring-ring"
                  checked={acumular === value}
                  disabled={sinSobrante}
                  onChange={() => setAcumular(value)}
                />
                <span>
                  <span className="font-medium">{label}</span>
                  <span className="block text-[13px] text-muted-foreground">{detail}</span>
                </span>
              </label>
            );
          })}
        </div>
        <p className="mt-2 text-[13px] text-muted-foreground">Si ya le cargaste un saldo inicial a {siguiente}, se respeta ese.</p>
      </fieldset>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className={primaryButton} onClick={() => onConfirm(acumular)} disabled={busy}>
          {busy ? 'Cerrando…' : 'Confirmar cierre'}
        </button>
        <button type="button" className={secondaryButton} onClick={onCancel} disabled={busy}>Cancelar</button>
      </div>
    </section>
  );
}

function ReportSkeleton() {
  return (
    <div aria-label="Cargando reporte" aria-busy="true" className="space-y-4">
      <div className="h-10 w-64 animate-pulse rounded-sm bg-[var(--skeleton)]" />
      <div className="h-20 w-full animate-pulse rounded-md bg-[var(--skeleton)]" />
      <div className="h-64 w-full animate-pulse rounded-md bg-[var(--skeleton)]" />
    </div>
  );
}

const MonthlyReportView = ({
  mes, moneda, report, evolution, status, error, actionError, busy, isMobile,
  onChangeMonth, onCloseMonth, onReopenMonth, onExportPdf, onRetry, onAddMovement,
}) => {
  const { formatAmount } = useAmountVisibility();
  const [confirming, setConfirming] = useState(false);
  const [viewing, setViewing] = useState(false);

  const header = (
    <div className={`border-b-[3px] border-double border-[var(--title-rule)] ${isMobile ? 'mb-4 pb-3' : 'mb-6 pb-[18px]'}`}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <MonthStepper mes={mes} onChangeMonth={(m) => { setConfirming(false); onChangeMonth(m); }} isMobile={isMobile} />
        {report && <EstadoPill estado={report.estado} />}
      </div>
    </div>
  );

  if (status === 'loading') return <div className={`mx-auto max-w-[1100px] ${isMobile ? 'px-4 pt-3' : ''}`}>{header}<ReportSkeleton /></div>;
  if (status === 'error' || !report) {
    return (
      <div className={`mx-auto max-w-[1100px] ${isMobile ? 'px-4 pt-3' : ''}`}>
        {header}
        <div className="rounded-[10px] border border-border bg-card p-5 text-sm text-foreground">
          <p>No pude cargar el reporte de {monthLabel(mes)}.{error ? ` ${error}` : ''}</p>
          <button type="button" className={`${secondaryButton} mt-3`} onClick={onRetry}>Reintentar</button>
        </div>
      </div>
    );
  }

  const monedas = report.monedas || [];
  // Pesos lead the report; every other currency follows in its own section.
  const resumen = monedas.find((m) => m.moneda === moneda) || monedas[0];
  const otrasMonedas = monedas.filter((m) => m !== resumen);
  const cerrado = report.estado === 'cerrado';
  const ordenadas = [resumen, ...otrasMonedas];
  const vacio = ordenadas.every((m) => m.cantidad_movimientos === 0);

  const actions = (
    <div className={`flex flex-wrap items-center gap-2 ${isMobile ? 'sticky bottom-[72px] z-10 -mx-4 border-t border-border bg-background/95 px-4 py-3' : ''}`}>
      {cerrado ? (
        <button type="button" className={secondaryButton} onClick={onReopenMonth} disabled={busy || !report.puede_reabrir}>
          <Unlock className="h-4 w-4" aria-hidden="true" /> Reabrir mes
        </button>
      ) : (
        <button type="button" className={primaryButton} onClick={() => setConfirming(true)} disabled={busy || !report.puede_cerrar || confirming}>
          <Lock className="h-4 w-4" aria-hidden="true" /> Cerrar mes
        </button>
      )}
      <button type="button" className={secondaryButton} onClick={() => setViewing(true)}>
        <Eye className="h-4 w-4" aria-hidden="true" /> Ver reporte
      </button>
      <button type="button" className={secondaryButton} onClick={() => onExportPdf()}>
        <Download className="h-4 w-4" aria-hidden="true" /> Descargar PDF
      </button>
    </div>
  );

  return (
    <div className={`mx-auto max-w-[1100px] pb-6 ${isMobile ? 'px-4 pt-3' : ''}`}>
      {header}

      {!isMobile && <div className="mb-5 flex flex-wrap items-center justify-end gap-3">{actions}</div>}

      {!cerrado && !report.puede_cerrar && report.motivo_no_cerrable && (
        <p className="mb-4 text-[13px] text-muted-foreground">{report.motivo_no_cerrable}</p>
      )}
      {cerrado && report.cerrado_en && (
        <p className="mb-4 text-[13px] text-muted-foreground">
          Cerrado el {new Date(report.cerrado_en).toLocaleDateString('es-AR')}. Los movimientos de este mes y de los anteriores están bloqueados.
          {report.saldo_acumulado === true && ` Lo que sobró pasó a ${monthLabel(shiftMonth(mes, 1))}.`}
          {report.saldo_acumulado === false && ` Lo que sobró no se acumuló en ${monthLabel(shiftMonth(mes, 1))}.`}
        </p>
      )}
      {cerrado && !report.puede_reabrir && report.motivo_no_reabrible && (
        <p className="mb-4 text-[13px] text-muted-foreground">{report.motivo_no_reabrible}</p>
      )}
      {actionError && (
        <p role="alert" className="mb-4 rounded-[6px] border border-[var(--overdue-border)] bg-[var(--overdue-surface)] px-3 py-2 text-sm text-[var(--overdue-text)]">
          {actionError}
        </p>
      )}
      {confirming && !cerrado && (
        <div className="mb-5">
          <CloseConfirmPanel
            mes={mes}
            monedas={monedas}
            formatAmount={formatAmount}
            busy={busy}
            onCancel={() => setConfirming(false)}
            onConfirm={async (acumular) => { await onCloseMonth(acumular); setConfirming(false); }}
          />
        </div>
      )}

      <div className={`grid gap-4 ${ordenadas.length > 1 && !isMobile ? 'grid-cols-2' : 'grid-cols-1'}`}>
        {ordenadas.map((m) => (
          <CurrencyPanel key={m.moneda} resumen={m} mes={mes} formatAmount={formatAmount} compact={ordenadas.length > 1} />
        ))}
      </div>

      {vacio ? (
        <div className="mt-6 rounded-[10px] border border-dashed border-border p-5">
          <p className="text-[13.5px] italic text-muted-foreground">
            No hay movimientos en {monthName(mes)}. Cargá tu primer movimiento o elegí otro mes.
          </p>
          <button type="button" className={`${secondaryButton} mt-3`} onClick={onAddMovement}>Cargar movimiento</button>
        </div>
      ) : (
        <>
          {ordenadas.filter((m) => m.cantidad_movimientos > 0).map((m) => (
            <section key={m.moneda} aria-label={`Gráficos de ${m.moneda}`} className="mt-10 space-y-8">
              <BalanceWaterfall resumen={{ ...m, mes }} formatAmount={formatAmount} isMobile={isMobile} />
              <ExpenseSplitBar resumen={m} formatAmount={formatAmount} isMobile={isMobile} />
            </section>
          ))}
          <div className={`mt-12 grid gap-x-12 gap-y-10 ${isMobile ? 'grid-cols-1' : 'grid-cols-2'}`}>
            <CategoryLedger kind="ingreso" monedas={ordenadas} formatAmount={formatAmount} />
            <CategoryLedger kind="gasto" monedas={ordenadas} formatAmount={formatAmount} />
          </div>
          <div className={`mt-12 grid gap-x-12 gap-y-8 border-t border-[var(--divider)] pt-8 ${isMobile ? 'grid-cols-1' : 'grid-cols-2'}`}>
            <BreakdownTable title="Gastos por método de pago" rows={resumen.gastos_por_metodo_pago} moneda={resumen.moneda} formatAmount={formatAmount} emptyText="Sin gastos este mes." isMobile={isMobile} />
            <div className="min-w-0 space-y-2">
              <DueTable resumen={resumen} formatAmount={formatAmount} isMobile={isMobile} />
              {resumen.aportes_objetivos > 0 && (
                <p className="text-[13px] text-muted-foreground">
                  Aportado a objetivos: <span className="font-mono text-foreground">{formatMoney(resumen.aportes_objetivos, resumen.moneda, formatAmount)}</span> (incluido en gastos).
                </p>
              )}
            </div>
          </div>
        </>
      )}

      <div className="mt-12">
        <EvolutionChart evolution={evolution} mes={mes} formatAmount={formatAmount} onSelectMonth={onChangeMonth} isMobile={isMobile} />
      </div>

      {isMobile && <div className="mt-6">{actions}</div>}

      <BalanceReportViewer
        open={viewing}
        report={report}
        moneda={moneda}
        onClose={() => setViewing(false)}
        onDownload={() => onExportPdf()}
      />
    </div>
  );
};

MonthlyReportView.propTypes = {
  mes: PropTypes.string.isRequired,
  moneda: PropTypes.string,
  report: PropTypes.object,
  evolution: PropTypes.object,
  status: PropTypes.oneOf(['loading', 'error', 'success']).isRequired,
  error: PropTypes.string,
  actionError: PropTypes.string,
  busy: PropTypes.bool,
  isMobile: PropTypes.bool,
  onChangeMonth: PropTypes.func.isRequired,
  onCloseMonth: PropTypes.func.isRequired,
  onReopenMonth: PropTypes.func.isRequired,
  onExportPdf: PropTypes.func.isRequired,
  onRetry: PropTypes.func.isRequired,
  onAddMovement: PropTypes.func.isRequired,
};

export default MonthlyReportView;
