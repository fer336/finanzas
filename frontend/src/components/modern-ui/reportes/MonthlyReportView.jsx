import { useState } from 'react';
import PropTypes from 'prop-types';
import { ChevronLeft, ChevronRight, Download, Lock, Unlock } from 'lucide-react';
import { useAmountVisibility } from '../../../contexts/AmountVisibilityContext';
import { BalanceWaterfall, EvolutionChart } from './ReportCharts';
import { formatMoney, monthLabel, monthName, percentLabel, shiftMonth } from './reportFormat';

/**
 * MonthlyReportView — presentational monthly balance (accountant style):
 * saldo inicial + ingresos − gastos = saldo final, per currency, with the
 * monthly waterfall, breakdowns, due payments and the multi-month evolution.
 * Data and actions come from the container (ModernReportesView).
 */

const buttonBase =
  'inline-flex items-center justify-center gap-2 rounded-[6px] px-[15px] py-2 text-sm font-semibold transition-[background-color,border-color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-60 motion-safe:hover:-translate-y-px motion-safe:disabled:hover:translate-y-0';
const primaryButton = `${buttonBase} border border-[var(--primary-active)] bg-primary text-primary-foreground hover:bg-[var(--primary-hover)] active:bg-[var(--primary-active)]`;
const secondaryButton = `${buttonBase} border border-border bg-secondary text-secondary-foreground hover:bg-[var(--card-hover)]`;

function MonthStepper({ mes, onChangeMonth, isMobile }) {
  const stepClass =
    'flex h-9 w-9 items-center justify-center rounded-[6px] border border-border text-muted-foreground transition-colors duration-150 hover:bg-[var(--card-hover)] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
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
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-[3px] font-mono text-[10.5px] uppercase tracking-[.06em] ${
        cerrado ? 'border-[var(--border-strong)] text-foreground' : 'border-border text-muted-foreground'
      }`}
    >
      <Icon className="h-3 w-3" aria-hidden="true" />
      {cerrado ? 'Mes cerrado' : 'Mes abierto'}
    </span>
  );
}

function BalanceEquation({ resumen, mes, formatAmount, isMobile }) {
  const money = (v, opts) => formatMoney(v, resumen.moneda, formatAmount, opts);
  const terms = [
    { op: null, label: 'Saldo inicial', value: money(resumen.saldo_inicial), tone: 'text-foreground' },
    { op: '+', label: 'Ingresos', value: money(resumen.total_ingresos, { sign: true }), tone: 'text-[var(--income-dark)] dark:text-[var(--income-light)]' },
    { op: '−', label: 'Gastos', value: money(-resumen.total_gastos, { sign: true }), tone: 'text-[var(--expense-dark)] dark:text-[var(--expense-light)]' },
  ];
  const previo = resumen.comparacion_mes_anterior;
  const delta = previo ? resumen.saldo_final - previo.saldo_final : null;

  return (
    <section aria-label="Ecuación del balance">
      <div
        role="group"
        aria-label={`Balance de ${monthLabel(mes)} en ${resumen.moneda}`}
        className={`grid gap-x-6 gap-y-3 border-b border-[var(--divider)] pb-5 ${isMobile ? 'grid-cols-1' : 'grid-cols-[repeat(3,auto)_1fr] items-end'}`}
      >
        {terms.map((t) => (
          <div key={t.label} className={isMobile ? 'flex items-baseline justify-between gap-4' : ''}>
            <p className="text-[12px] font-medium text-muted-foreground">{t.label}</p>
            <p className={`font-mono text-[18px] font-semibold tabular-nums ${t.tone}`}>{t.value}</p>
          </div>
        ))}
        <div className={isMobile ? 'flex items-baseline justify-between gap-4 border-t border-[var(--divider)] pt-3' : 'justify-self-end text-right'}>
          <p className="text-[12px] font-medium text-muted-foreground">= Saldo final</p>
          <p className={`font-serif font-bold tabular-nums leading-none text-foreground ${isMobile ? 'text-[26px]' : 'text-[38px]'}`}>
            {money(resumen.saldo_final)}
          </p>
        </div>
      </div>
      {previo && (
        <p className="mt-2 text-[13px] text-muted-foreground">
          Mes anterior: saldo final {money(previo.saldo_final)}
          {delta !== 0 && ` (${money(delta, { sign: true })} este mes)`}
        </p>
      )}
    </section>
  );
}

function BreakdownTable({ title, rows, moneda, formatAmount, emptyText }) {
  return (
    <div className="min-w-0">
      <table aria-label={title} className="w-full border-collapse text-sm">
        <caption className="mb-2 text-left text-base font-semibold text-foreground">{title}</caption>
        <thead>
          <tr className="font-mono text-[10.5px] uppercase tracking-[.08em] text-muted-foreground">
            <th scope="col" className="py-2 pr-3 text-left font-medium">Concepto</th>
            <th scope="col" className="py-2 pr-3 text-right font-medium">Monto</th>
            <th scope="col" className="py-2 text-right font-medium">%</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr><td colSpan={3} className="py-3 text-[13.5px] italic text-muted-foreground">{emptyText}</td></tr>
          )}
          {rows.map((r) => (
            <tr key={r.id ?? r.nombre} className="border-t border-[var(--divider)]">
              <td className="py-2 pr-3">
                <span className="flex items-center gap-2 text-foreground">
                  <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: r.color || 'var(--muted-foreground)' }} />
                  {r.nombre}
                </span>
              </td>
              <td className="whitespace-nowrap py-2 pr-3 text-right font-mono tabular-nums text-foreground">{formatMoney(r.total, moneda, formatAmount)}</td>
              <td className="py-2 text-right font-mono tabular-nums text-muted-foreground">{percentLabel(r.porcentaje)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DueTable({ resumen, formatAmount, isMobile }) {
  const rows = resumen.vencimientos || [];
  return (
    <table aria-label="Vencimientos del mes" className="w-full border-collapse text-sm">
      <caption className="mb-2 text-left text-base font-semibold text-foreground">Vencimientos del mes</caption>
      <thead>
        <tr className="font-mono text-[10.5px] uppercase tracking-[.08em] text-muted-foreground">
          <th scope="col" className="py-2 pr-3 text-left font-medium">Vencimiento</th>
          {!isMobile && <th scope="col" className="py-2 pr-3 text-left font-medium">Fecha</th>}
          <th scope="col" className="py-2 pr-3 text-right font-medium">Monto</th>
          <th scope="col" className="py-2 text-right font-medium">Estado</th>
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
                <span className={`rounded-full border px-2 py-[3px] font-mono text-[10.5px] uppercase ${pagado ? 'border-[var(--paid-text)] text-[var(--paid-text)]' : 'border-[var(--pending-border)] text-[var(--pending-text)] dark:text-[var(--accent-foreground)]'}`}>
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
  const siguiente = monthLabel(shiftMonth(mes, 1));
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
            El saldo final <span className="font-mono font-semibold">{formatMoney(r.saldo_final, r.moneda, formatAmount)}</span> pasa a ser el saldo inicial de {siguiente}.
          </li>
        ))}
        <li>No vas a poder cargar, editar ni borrar movimientos de este mes ni de los anteriores hasta reabrirlo.</li>
      </ul>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className={primaryButton} onClick={onConfirm} disabled={busy}>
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
  onChangeMonth, onChangeCurrency, onCloseMonth, onReopenMonth, onExportPdf, onRetry, onAddMovement,
}) => {
  const { formatAmount } = useAmountVisibility();
  const [confirming, setConfirming] = useState(false);

  const header = (
    <div className={`border-b-[3px] border-double border-[var(--title-rule)] ${isMobile ? 'mb-4 pb-3' : 'mb-6 pb-[18px]'}`}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <MonthStepper mes={mes} onChangeMonth={(m) => { setConfirming(false); onChangeMonth(m); }} isMobile={isMobile} />
        {report && <EstadoPill estado={report.estado} />}
      </div>
    </div>
  );

  if (status === 'loading') return <div className="mx-auto max-w-[1100px]">{header}<ReportSkeleton /></div>;
  if (status === 'error' || !report) {
    return (
      <div className="mx-auto max-w-[1100px]">
        {header}
        <div className="rounded-[10px] border border-border bg-card p-5 text-sm text-foreground">
          <p>No pude cargar el reporte de {monthLabel(mes)}.{error ? ` ${error}` : ''}</p>
          <button type="button" className={`${secondaryButton} mt-3`} onClick={onRetry}>Reintentar</button>
        </div>
      </div>
    );
  }

  const monedas = report.monedas || [];
  const resumen = monedas.find((m) => m.moneda === moneda) || monedas[0];
  const cerrado = report.estado === 'cerrado';
  const vacio = resumen.cantidad_movimientos === 0;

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
      <button type="button" className={secondaryButton} onClick={() => onExportPdf(resumen)}>
        <Download className="h-4 w-4" aria-hidden="true" /> Descargar PDF
      </button>
    </div>
  );

  return (
    <div className="mx-auto max-w-[1100px] pb-6">
      {header}

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        {monedas.length > 1 ? (
          <div role="tablist" aria-label="Moneda" className="inline-flex rounded-full border border-border p-0.5">
            {monedas.map((m) => (
              <button
                key={m.moneda}
                type="button"
                role="tab"
                aria-selected={m.moneda === resumen.moneda}
                onClick={() => onChangeCurrency(m.moneda)}
                className={`rounded-full px-3 py-1 font-mono text-[12px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  m.moneda === resumen.moneda ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-[var(--card-hover)]'
                }`}
              >
                {m.moneda}
              </button>
            ))}
          </div>
        ) : <span className="font-mono text-[12px] text-muted-foreground">{resumen.moneda}</span>}
        {!isMobile && actions}
      </div>

      {!cerrado && !report.puede_cerrar && report.motivo_no_cerrable && (
        <p className="mb-4 text-[13px] text-muted-foreground">{report.motivo_no_cerrable}</p>
      )}
      {cerrado && report.cerrado_en && (
        <p className="mb-4 text-[13px] text-muted-foreground">
          Cerrado el {new Date(report.cerrado_en).toLocaleDateString('es-AR')}. Los movimientos de este mes y de los anteriores están bloqueados.
        </p>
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
            onConfirm={async () => { await onCloseMonth(); setConfirming(false); }}
          />
        </div>
      )}

      <BalanceEquation resumen={resumen} mes={mes} formatAmount={formatAmount} isMobile={isMobile} />

      {vacio ? (
        <div className="mt-6 rounded-[10px] border border-dashed border-border p-5">
          <p className="text-[13.5px] italic text-muted-foreground">
            No hay movimientos en {monthName(mes)}. Cargá tu primer movimiento o elegí otro mes.
          </p>
          <button type="button" className={`${secondaryButton} mt-3`} onClick={onAddMovement}>Cargar movimiento</button>
        </div>
      ) : (
        <>
          <div className="mt-6">
            <BalanceWaterfall resumen={{ ...resumen, mes }} formatAmount={formatAmount} isMobile={isMobile} />
          </div>
          <div className={`mt-8 grid gap-8 ${isMobile ? 'grid-cols-1' : 'grid-cols-2'}`}>
            <BreakdownTable title="Ingresos por categoría" rows={resumen.ingresos_por_categoria} moneda={resumen.moneda} formatAmount={formatAmount} emptyText="Sin ingresos este mes." />
            <BreakdownTable title="Gastos por categoría" rows={resumen.gastos_por_categoria} moneda={resumen.moneda} formatAmount={formatAmount} emptyText="Sin gastos este mes." />
            <BreakdownTable title="Gastos por método de pago" rows={resumen.gastos_por_metodo_pago} moneda={resumen.moneda} formatAmount={formatAmount} emptyText="Sin gastos este mes." />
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

      <div className="mt-10">
        <EvolutionChart evolution={evolution} mes={mes} formatAmount={formatAmount} onSelectMonth={onChangeMonth} isMobile={isMobile} />
      </div>

      {isMobile && <div className="mt-6">{actions}</div>}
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
  onChangeCurrency: PropTypes.func.isRequired,
  onCloseMonth: PropTypes.func.isRequired,
  onReopenMonth: PropTypes.func.isRequired,
  onExportPdf: PropTypes.func.isRequired,
  onRetry: PropTypes.func.isRequired,
  onAddMovement: PropTypes.func.isRequired,
};

export default MonthlyReportView;
