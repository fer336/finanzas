import { useState } from 'react';
import PropTypes from 'prop-types';
import { ChevronDown } from 'lucide-react';
import {
  formatMoney, monthLabel, monthName, monthResult, percentChange, percentLabel, savingsRate, signedPercent,
} from './reportFormat';

/**
 * Building blocks of the monthly report: one panel per currency (what came in,
 * what went out, the result and the balance) and the category ledgers, where each
 * category expands to the movements behind it.
 */

const CURRENCY_NAMES = { ARS: 'Pesos', USD: 'Dólares' };

function currencyName(moneda) {
  return CURRENCY_NAMES[moneda] || moneda;
}

function verdict(resultado, tasa, money) {
  if (resultado > 0) {
    return tasa !== null && tasa !== undefined
      ? `Entró más de lo que salió: te quedó el ${percentLabel(tasa)} de lo que ingresó.`
      : 'Entró más de lo que salió.';
  }
  if (resultado < 0) return `Salió más de lo que entró: gastaste ${money(-resultado)} por encima de tus ingresos.`;
  return 'Entró lo mismo que salió.';
}

function MonthStrip({ resumen }) {
  const max = Math.max(resumen.total_ingresos, resumen.total_gastos) || 1;
  const rows = [
    { kind: 'ingreso', label: 'Entró', value: resumen.total_ingresos },
    { kind: 'gasto', label: 'Salió', value: resumen.total_gastos },
  ];
  return (
    <div className="report-strip" aria-hidden="true">
      {rows.map((r) => (
        <div key={r.kind} className="grid grid-cols-[3.25rem_minmax(0,1fr)] items-center gap-3">
          <span className="text-[12.5px] text-muted-foreground">{r.label}</span>
          <div className="report-strip-track">
            <div className="report-strip-fill" data-kind={r.kind} style={{ transform: `scaleX(${r.value / max})` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

MonthStrip.propTypes = { resumen: PropTypes.object.isRequired };

/** One currency at a glance: result first, then income, expenses, savings and balance. */
export function CurrencyPanel({ resumen, mes, formatAmount, compact = false }) {
  const money = (v, opts) => formatMoney(v, resumen.moneda, formatAmount, opts);
  const resultado = monthResult(resumen);
  const previo = resumen.comparacion_mes_anterior;
  const tasa = savingsRate(resumen);
  const tasaPrevia = previo ? savingsRate(previo) : null;
  const contra = (actual, anterior) => {
    const cambio = previo ? percentChange(actual, anterior) : null;
    return cambio === null ? 'Sin datos del mes anterior' : `${signedPercent(cambio)} contra ${monthName(previo.mes)}`;
  };
  const tone = resultado < 0
    ? 'text-[var(--expense-dark)] dark:text-[var(--expense-light)]'
    : 'text-foreground';
  const figures = [
    {
      key: 'ingresos', label: 'Entró', value: money(resumen.total_ingresos, { sign: true }),
      tone: 'text-[var(--income-dark)] dark:text-[var(--income-light)]',
      note: contra(resumen.total_ingresos, previo?.total_ingresos),
    },
    {
      key: 'gastos', label: 'Salió', value: money(-resumen.total_gastos, { sign: true }),
      tone: 'text-[var(--expense-dark)] dark:text-[var(--expense-light)]',
      note: contra(resumen.total_gastos, previo?.total_gastos),
    },
    {
      key: 'ahorro', label: 'Ahorro', value: tasa === null || tasa === undefined ? 'Sin ingresos' : percentLabel(tasa),
      tone: 'text-foreground',
      note: tasaPrevia === null || tasaPrevia === undefined ? 'Sin datos del mes anterior' : `${percentLabel(tasaPrevia)} en ${monthName(previo.mes)}`,
    },
  ];

  return (
    <section
      role="group"
      aria-label={`Resultado de ${monthLabel(mes)} en ${resumen.moneda}`}
      className="report-panel flex min-w-0 flex-col gap-5 rounded-[12px] border border-[var(--border-strong)] bg-[var(--surface-violet)] p-5 sm:p-6"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[15px] font-semibold text-foreground">{currencyName(resumen.moneda)}</h2>
        <span className="font-mono text-[12px] text-muted-foreground">{resumen.moneda}</span>
      </div>

      <div className="min-w-0">
        <p className="text-[13.5px] font-medium text-muted-foreground">Resultado de {monthName(mes)}</p>
        <p className={`report-result-figure mt-1.5 ${compact ? 'report-result-figure--compact' : ''} ${tone}`}>{money(resultado, { sign: true })}</p>
        <p className="mt-2.5 max-w-[46ch] text-[14.5px] leading-snug text-foreground">{verdict(resultado, tasa, money)}</p>
        {previo && (
          <p className="mt-1.5 text-[13px] text-muted-foreground">
            En {monthName(previo.mes)}: {money(monthResult(previo), { sign: true })}
          </p>
        )}
      </div>

      <MonthStrip resumen={resumen} />

      <ul
        aria-label={`Ingresos, gastos y ahorro de ${monthLabel(mes)} en ${resumen.moneda}`}
        className="m-0 grid list-none grid-cols-1 gap-3 p-0 min-[460px]:grid-cols-3"
      >
        {figures.map((f) => (
          <li key={f.key} className="min-w-0">
            <p className="text-[12.5px] font-medium text-muted-foreground">{f.label}</p>
            <p className={`mt-0.5 break-words font-mono text-[14.5px] font-semibold leading-snug tabular-nums ${f.tone}`}>{f.value}</p>
            <p className="mt-0.5 text-[12px] text-muted-foreground">{f.note}</p>
          </li>
        ))}
      </ul>

      <div role="group" aria-label={`Saldo del mes en ${resumen.moneda}`} className="border-t border-[var(--divider)] pt-4">
        <dl className="m-0 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 text-[13.5px]">
          <dt className="text-muted-foreground">Saldo inicial del mes</dt>
          <dd className="m-0 text-right font-mono tabular-nums text-foreground">{money(resumen.saldo_inicial)}</dd>
          {Boolean(resumen.cambios_neto) && (
            <>
              <dt className="text-muted-foreground">Cambios de moneda</dt>
              <dd className="m-0 text-right font-mono tabular-nums text-foreground">{money(resumen.cambios_neto, { sign: true })}</dd>
            </>
          )}
          <dt className="font-medium text-foreground">Saldo al terminar el mes</dt>
          <dd className="m-0 text-right font-mono font-semibold tabular-nums text-foreground">{money(resumen.saldo_final)}</dd>
        </dl>
      </div>
    </section>
  );
}

CurrencyPanel.propTypes = {
  resumen: PropTypes.object.isRequired,
  mes: PropTypes.string.isRequired,
  formatAmount: PropTypes.func.isRequired,
  compact: PropTypes.bool,
};

function shortDate(fecha) {
  const [, mm, dd] = String(fecha || '').split('-');
  return dd && mm ? `${dd}/${mm}` : '';
}

const KINDS = {
  gasto: {
    title: 'Gastos',
    button: (n) => `${n}: ver en qué se gastó`,
    list: (n) => `Gastos de ${n}`,
    bar: 'var(--expense)',
    empty: (moneda) => `Sin gastos en ${moneda} este mes.`,
  },
  ingreso: {
    title: 'Ingresos',
    button: (n) => `${n}: ver de dónde vino`,
    list: (n) => `Ingresos de ${n}`,
    bar: 'var(--income)',
    empty: (moneda) => `Sin ingresos en ${moneda} este mes.`,
  },
};

function CategoryRow({ row, kind, moneda, formatAmount, compare }) {
  const [open, setOpen] = useState(false);
  const config = KINDS[kind];
  // Rows of months closed before the detail existed have no movements to show.
  const movimientos = Array.isArray(row.movimientos) ? row.movimientos : [];
  const canExpand = movimientos.length > 0;
  const detailId = `detalle-${kind}-${moneda}-${row.id ?? row.nombre}`.replace(/\s+/g, '-');
  const cambio = compare && row.total_mes_anterior !== undefined ? percentChange(row.total, row.total_mes_anterior) : undefined;
  const pct = Math.max(0, Math.min(100, Number(row.porcentaje) || 0));

  const summary = (
    <>
      <span className="flex min-w-0 items-center gap-2">
        <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: row.color || 'var(--muted-foreground)' }} />
        <span className="truncate text-[14.5px] font-medium text-foreground">{row.nombre}</span>
        {canExpand && (
          <ChevronDown
            aria-hidden="true"
            className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
          />
        )}
      </span>
      <span className="whitespace-nowrap text-right font-mono text-[14px] font-semibold tabular-nums text-foreground">
        {formatMoney(row.total, moneda, formatAmount)}
      </span>
      <span className="col-span-2 flex items-center gap-3">
        <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--muted)]" aria-hidden="true">
          <span className="block h-full rounded-full" style={{ width: `${pct}%`, background: config.bar }} />
        </span>
        <span className="w-12 shrink-0 text-right font-mono text-[12px] tabular-nums text-muted-foreground">{percentLabel(row.porcentaje)}</span>
        {cambio !== undefined && (
          <span className="w-20 shrink-0 text-right font-mono text-[12px] tabular-nums text-muted-foreground">
            {cambio === null ? 'Nuevo' : signedPercent(cambio)}
          </span>
        )}
      </span>
    </>
  );
  const rowClass = 'grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-1 py-3 text-left';

  return (
    <li className="border-t border-[var(--divider)] first:border-t-0">
      {canExpand ? (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? detailId : undefined}
          aria-label={config.button(row.nombre)}
          onClick={() => setOpen((v) => !v)}
          className={`${rowClass} rounded-[8px] transition-colors duration-150 hover:bg-[var(--card-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
        >
          {summary}
        </button>
      ) : (
        <div className={rowClass}>{summary}</div>
      )}
      {open && (
        <ul id={detailId} aria-label={config.list(row.nombre)} className="mb-3 ml-5 flex flex-col gap-2 border-l border-[var(--divider)] pl-4">
          {movimientos.map((m) => (
            <li key={m.id} className="grid grid-cols-[2.75rem_minmax(0,1fr)_auto] items-baseline gap-x-3 text-[13px]">
              <span className="font-mono tabular-nums text-muted-foreground">{shortDate(m.fecha)}</span>
              <span className="min-w-0 text-foreground">
                <span className="block break-words">{m.descripcion}</span>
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
      )}
    </li>
  );
}

CategoryRow.propTypes = {
  row: PropTypes.object.isRequired,
  kind: PropTypes.oneOf(['gasto', 'ingreso']).isRequired,
  moneda: PropTypes.string.isRequired,
  formatAmount: PropTypes.func.isRequired,
  compare: PropTypes.bool,
};

/**
 * "Ingresos" or "Gastos" for every currency: the categories of each currency,
 * largest first, each one expanding to its movements.
 */
export function CategoryLedger({ kind, monedas, formatAmount }) {
  const config = KINDS[kind];
  const key = kind === 'gasto' ? 'gastos_por_categoria' : 'ingresos_por_categoria';
  const totalKey = kind === 'gasto' ? 'total_gastos' : 'total_ingresos';
  const headingId = `ledger-${kind}`;
  const varias = monedas.length > 1;
  return (
    <section aria-labelledby={headingId} className="min-w-0">
      <h2 id={headingId} className="text-[18px] font-semibold text-foreground">{config.title}</h2>
      <div className="mt-3 flex flex-col gap-6">
        {monedas.map((resumen) => {
          const rows = resumen[key] || [];
          return (
            <div key={resumen.moneda} className="min-w-0">
              {varias && (
                <div className="mb-1 flex items-baseline justify-between gap-3 border-b border-[var(--border-strong)] pb-2">
                  <h3 className="text-[13.5px] font-semibold text-muted-foreground">{currencyName(resumen.moneda)}</h3>
                  <span className="font-mono text-[13px] tabular-nums text-muted-foreground">
                    {formatMoney(resumen[totalKey], resumen.moneda, formatAmount)}
                  </span>
                </div>
              )}
              {rows.length === 0 ? (
                <p className="py-3 text-[13.5px] italic text-muted-foreground">{config.empty(resumen.moneda)}</p>
              ) : (
                <ul aria-label={`${config.title} por categoría en ${resumen.moneda}`} className="m-0 list-none p-0">
                  {rows.map((row) => (
                    <CategoryRow
                      key={row.id ?? row.nombre}
                      row={row}
                      kind={kind}
                      moneda={resumen.moneda}
                      formatAmount={formatAmount}
                      compare
                    />
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

CategoryLedger.propTypes = {
  kind: PropTypes.oneOf(['gasto', 'ingreso']).isRequired,
  monedas: PropTypes.arrayOf(PropTypes.object).isRequired,
  formatAmount: PropTypes.func.isRequired,
};
