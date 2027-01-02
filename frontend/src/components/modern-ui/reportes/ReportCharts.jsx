import { useId, useState } from 'react';
import PropTypes from 'prop-types';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { OTHERS_ID, expenseSplit, formatMoney, monthLabel, monthResult, percentLabel, shortMonthLabel, waterfallSteps } from './reportFormat';

// Income and expense greens/reds are indistinguishable for deuteranopes
// (validated ΔE 0.4), so color never carries meaning alone: expenses are
// hatched, go downwards, and every bar carries a signed label.
const FILL = {
  total: 'var(--primary)',
  ingreso: 'var(--income)',
  gasto: 'url(#report-expense-hatch)',
  cambio: 'var(--info)',
};

const tooltipStyle = {
  background: 'var(--card)',
  border: '1px solid var(--border)',
  borderRadius: 8,
  fontSize: 12.5,
  color: 'var(--foreground)',
};

const axisTick = { fill: 'var(--muted-foreground)', fontSize: 11 };
const MONO = "'JetBrains Mono', ui-monospace, monospace";

function ExpenseHatch() {
  return (
    <defs>
      <pattern id="report-expense-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="6" height="6" fill="var(--expense)" />
        <line x1="0" y1="0" x2="0" y2="6" stroke="var(--surface)" strokeWidth="2" />
      </pattern>
    </defs>
  );
}

const compact = (value) =>
  new Intl.NumberFormat('es-AR', { notation: 'compact', maximumFractionDigits: 1 }).format(value);

export function BalanceWaterfall({ resumen, formatAmount, isMobile }) {
  const captionId = useId();
  const steps = waterfallSteps(resumen, { maxCategories: isMobile ? 4 : 6 }).map((s) => ({
    ...s,
    range: [Math.min(s.start, s.end), Math.max(s.start, s.end)],
    // Currency is named in the caption; labels stay short so they fit on one line
    labelText: formatMoney(s.value, '', formatAmount, { sign: true, decimals: 0 }).replace(/^([+−]?) /, '$1'),
  }));
  const vertical = isMobile; // horizontal bars on narrow screens
  const height = vertical ? Math.max(220, steps.length * 44) : 280;

  return (
    <figure className="m-0" aria-labelledby={captionId}>
      <figcaption id={captionId} className="mb-1 text-[15px] font-semibold text-foreground">Cómo se armó el saldo en {resumen.moneda}</figcaption>
      <p className="mb-3 text-[13px] text-muted-foreground">
        Del saldo inicial de {monthLabel(resumen.mes)}, lo que entró y lo que se fue en cada categoría, hasta el saldo al terminar el mes.
      </p>
      <div style={{ height }} aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={steps}
            layout={vertical ? 'vertical' : 'horizontal'}
            margin={vertical ? { top: 4, right: 96, bottom: 4, left: 8 } : { top: 24, right: 8, bottom: 4, left: 8 }}
            barCategoryGap={vertical ? 8 : '24%'}
          >
            <ExpenseHatch />
            <CartesianGrid stroke="var(--chart-grid)" vertical={vertical} horizontal={!vertical} />
            {vertical ? (
              <>
                <XAxis type="number" tick={axisTick} tickFormatter={compact} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="label" width={96} tick={axisTick} axisLine={false} tickLine={false} />
              </>
            ) : (
              <>
                <XAxis dataKey="label" tick={axisTick} axisLine={false} tickLine={false} interval={0} />
                <YAxis tick={axisTick} tickFormatter={compact} axisLine={false} tickLine={false} width={56} />
              </>
            )}
            <ReferenceLine {...(vertical ? { x: 0 } : { y: 0 })} stroke="var(--chart-axis-line)" />
            <Tooltip
              cursor={{ fill: 'var(--muted)', opacity: 0.4 }}
              contentStyle={tooltipStyle}
              formatter={(_, __, item) => [formatMoney(item.payload.value, resumen.moneda, formatAmount, { sign: true }), item.payload.label]}
              labelFormatter={() => ''}
            />
            <Bar dataKey="range" radius={2} maxBarSize={72} isAnimationActive={false}>
              {steps.map((s) => (
                <Cell key={s.key} fill={FILL[s.kind]} />
              ))}
              <LabelList
                dataKey="labelText"
                position={vertical ? 'right' : 'top'}
                style={{ fill: 'var(--foreground)', fontSize: 11, fontFamily: MONO, whiteSpace: 'nowrap' }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>Saldo del mes en {resumen.moneda}, paso a paso</caption>
        <thead><tr><th>Paso</th><th>Monto</th></tr></thead>
        <tbody>
          {steps.map((s) => (
            <tr key={s.key}>
              <td>{s.label}</td>
              <td>{formatMoney(s.value, resumen.moneda, formatAmount, { sign: true })}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

BalanceWaterfall.propTypes = {
  resumen: PropTypes.object.isRequired,
  formatAmount: PropTypes.func.isRequired,
  isMobile: PropTypes.bool,
};

const OTHER_FILL = 'var(--border-strong)';
const UNCOLORED_FILL = 'var(--muted-foreground)';

/**
 * One horizontal bar split by expense category, with the legend below it.
 * Segments carry the category's own color (the same dot as in the ledger);
 * the legend names every segment with its amount and share, so color is never
 * the only cue. Hovering or focusing a segment or a row dims the other segments
 * and marks the row.
 */
export function ExpenseSplitBar({ resumen, formatAmount, isMobile }) {
  const [active, setActive] = useState(null);
  const captionId = useId();
  const segmentos = expenseSplit(resumen, { maxSegments: isMobile ? 5 : 7 });
  if (!segmentos.length) return null;
  const fill = (s) => (s.id === OTHERS_ID ? OTHER_FILL : s.color || UNCOLORED_FILL);
  const dim = (s) => (active && active !== s.id ? 'opacity-35' : 'opacity-100');
  const total = segmentos.reduce((sum, s) => sum + s.total, 0);

  return (
    <figure className="m-0" aria-labelledby={captionId}>
      <figcaption id={captionId} className="mb-1 text-[15px] font-semibold text-foreground">En qué se fue la plata en {resumen.moneda}</figcaption>
      <p className="mb-3 text-[13px] text-muted-foreground">
        {formatMoney(total, resumen.moneda, formatAmount)} en gastos, repartidos por categoría.
      </p>
      <div className="flex h-5 w-full gap-[2px] overflow-hidden rounded-[4px]" aria-hidden="true" onMouseLeave={() => setActive(null)}>
        {segmentos.map((s) => (
          <div
            key={s.id}
            title={`${s.nombre}: ${formatMoney(s.total, resumen.moneda, formatAmount)} (${percentLabel(s.porcentaje)})`}
            className={`h-full min-w-[3px] transition-opacity duration-150 ${dim(s)}`}
            style={{ width: `${s.porcentaje}%`, background: fill(s) }}
            onMouseEnter={() => setActive(s.id)}
          />
        ))}
      </div>
      <ul className={`m-0 mt-4 grid list-none gap-x-8 gap-y-1 p-0 ${isMobile ? 'grid-cols-1' : 'grid-cols-2'}`} onMouseLeave={() => setActive(null)}>
        {segmentos.map((s) => (
          <li
            key={s.id}
            tabIndex={0}
            onMouseEnter={() => setActive(s.id)}
            onFocus={() => setActive(s.id)}
            onBlur={() => setActive(null)}
            className={`flex items-center gap-2.5 rounded-[6px] px-2 py-1.5 text-[13.5px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${active === s.id ? 'bg-[var(--card-hover)]' : ''}`}
          >
            <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: fill(s) }} />
            <span className="min-w-0 flex-1 truncate text-foreground">{s.nombre}</span>
            <span className="font-mono tabular-nums text-foreground">{formatMoney(s.total, resumen.moneda, formatAmount)}</span>
            <span className="w-12 shrink-0 text-right font-mono text-[12px] tabular-nums text-muted-foreground">{percentLabel(s.porcentaje)}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

ExpenseSplitBar.propTypes = {
  resumen: PropTypes.object.isRequired,
  formatAmount: PropTypes.func.isRequired,
  isMobile: PropTypes.bool,
};

export function EvolutionChart({ evolution, mes, formatAmount, onSelectMonth, isMobile }) {
  const puntos = (evolution?.meses || []).slice(isMobile ? -6 : -12).map((p) => ({
    ...p,
    eje: shortMonthLabel(p.mes),
    resultado: monthResult(p),
  }));
  if (!puntos.length) return null;
  const moneda = evolution.moneda;
  const money = (v, opts) => formatMoney(v, moneda, formatAmount, { decimals: 0, ...opts });

  return (
    <figure className="m-0">
      <figcaption className="mb-1 text-[15px] font-semibold text-foreground">Resultado mes a mes</figcaption>
      <p className="mb-3 text-[13px] text-muted-foreground">
        Lo que quedó (o faltó) cada mes en {moneda}, de los últimos {puntos.length} meses. Tocá un mes para verlo.
      </p>
      <div className="h-[240px]" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={puntos}
            margin={{ top: 20, right: 8, bottom: 0, left: 8 }}
            onClick={(e) => e?.activePayload?.[0] && onSelectMonth(e.activePayload[0].payload.mes)}
          >
            <ExpenseHatch />
            <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
            <XAxis
              dataKey="eje"
              tick={({ x, y, payload, index }) => (
                <text
                  x={x} y={y + 12} textAnchor="middle" fontSize={11}
                  fill={puntos[index]?.mes === mes ? 'var(--foreground)' : 'var(--muted-foreground)'}
                  fontWeight={puntos[index]?.mes === mes ? 600 : 400}
                >
                  {payload.value}
                </text>
              )}
              axisLine={false} tickLine={false}
            />
            <YAxis tick={axisTick} tickFormatter={compact} axisLine={false} tickLine={false} width={56} />
            <ReferenceLine y={0} stroke="var(--chart-axis-line)" />
            <Tooltip
              cursor={{ fill: 'var(--muted)', opacity: 0.4 }}
              contentStyle={tooltipStyle}
              labelFormatter={(_, payload) => (payload?.[0] ? monthLabel(payload[0].payload.mes) : '')}
              formatter={(_, __, item) => [
                `${money(item.payload.resultado, { sign: true })} (entró ${money(item.payload.total_ingresos)}, salió ${money(item.payload.total_gastos)})`,
                'Resultado',
              ]}
            />
            <Bar dataKey="resultado" radius={2} isAnimationActive={false} cursor="pointer">
              {puntos.map((p) => (
                <Cell
                  key={p.mes}
                  fill={p.resultado < 0 ? 'url(#report-expense-hatch)' : 'var(--income)'}
                  fillOpacity={p.mes === mes ? 1 : 0.55}
                />
              ))}
              <LabelList
                dataKey="resultado"
                position="top"
                content={({ x, y, width, height, index }) => {
                  const p = puntos[index];
                  if (!p || p.mes !== mes) return null;
                  const below = p.resultado < 0;
                  const top = Math.min(y, y + height);
                  const bottom = Math.max(y, y + height);
                  return (
                    <text
                      x={x + width / 2} y={below ? bottom + 14 : top - 6} textAnchor="middle"
                      style={{ fill: 'var(--foreground)', fontSize: 11, fontFamily: MONO }}
                    >
                      {formatMoney(p.resultado, '', formatAmount, { sign: true, decimals: 0 }).replace(/^([+−]?) /, '$1')}
                    </text>
                  );
                }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>Resultado mensual en {moneda}</caption>
        <thead><tr><th>Mes</th><th>Ingresos</th><th>Gastos</th><th>Resultado</th><th>Saldo final</th></tr></thead>
        <tbody>
          {puntos.map((p) => (
            <tr key={p.mes}>
              <td>{monthLabel(p.mes)}</td>
              <td>{money(p.total_ingresos)}</td>
              <td>{money(p.total_gastos)}</td>
              <td>{money(p.resultado, { sign: true })}</td>
              <td>{money(p.saldo_final)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

EvolutionChart.propTypes = {
  evolution: PropTypes.object,
  mes: PropTypes.string.isRequired,
  formatAmount: PropTypes.func.isRequired,
  onSelectMonth: PropTypes.func.isRequired,
  isMobile: PropTypes.bool,
};
