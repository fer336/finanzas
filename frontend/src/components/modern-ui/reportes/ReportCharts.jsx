import PropTypes from 'prop-types';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatMoney, monthLabel, shortMonthLabel, waterfallSteps } from './reportFormat';

// Income and expense greens/reds are indistinguishable for deuteranopes
// (validated ΔE 0.4), so color never carries meaning alone: expenses are
// hatched, go downwards, and every bar carries a signed label.
const FILL = {
  total: 'var(--primary)',
  ingreso: 'var(--income)',
  gasto: 'url(#report-expense-hatch)',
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

// Legend and labels wear text tokens; the swatch beside them carries identity.
const legendText = (value) => <span style={{ color: 'var(--foreground)' }}>{value}</span>;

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
  const steps = waterfallSteps(resumen, { maxCategories: isMobile ? 4 : 6 }).map((s) => ({
    ...s,
    range: [Math.min(s.start, s.end), Math.max(s.start, s.end)],
    // Currency is named in the caption; labels stay short so they fit on one line
    labelText: formatMoney(s.value, '', formatAmount, { sign: s.kind !== 'total', decimals: 0 }).replace(/^([+−]?) /, '$1'),
  }));
  const vertical = isMobile; // horizontal bars on narrow screens
  const height = vertical ? Math.max(220, steps.length * 44) : 280;

  return (
    <figure className="m-0">
      <figcaption className="mb-2 text-[13px] text-muted-foreground">
        Cómo se movió el saldo en {monthLabel(resumen.mes)} ({resumen.moneda})
      </figcaption>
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
              formatter={(_, __, item) => [formatMoney(item.payload.value, resumen.moneda, formatAmount, { sign: item.payload.kind !== 'total' }), item.payload.label]}
              labelFormatter={() => ''}
            />
            <Bar dataKey="range" radius={2} isAnimationActive={false}>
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
    </figure>
  );
}

BalanceWaterfall.propTypes = {
  resumen: PropTypes.object.isRequired,
  formatAmount: PropTypes.func.isRequired,
  isMobile: PropTypes.bool,
};

export function EvolutionChart({ evolution, mes, formatAmount, onSelectMonth, isMobile }) {
  const puntos = (evolution?.meses || []).slice(isMobile ? -6 : -12).map((p) => ({
    ...p,
    eje: shortMonthLabel(p.mes),
    gastosNeg: -p.total_gastos,
  }));
  if (!puntos.length) return null;
  const moneda = evolution.moneda;
  const money = (v) => formatMoney(v, moneda, formatAmount, { decimals: 0 });

  return (
    <figure className="m-0">
      <figcaption className="mb-2 text-[13px] text-muted-foreground">
        Ingresos, gastos y saldo final de los últimos {puntos.length} meses ({moneda})
      </figcaption>
      <div className="h-[260px]" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={puntos}
            margin={{ top: 8, right: 8, bottom: 0, left: 8 }}
            stackOffset="sign"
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
              contentStyle={tooltipStyle}
              labelFormatter={(_, payload) => (payload?.[0] ? monthLabel(payload[0].payload.mes) : '')}
              formatter={(value, name) => [money(Math.abs(value)), name]}
            />
            <Legend wrapperStyle={{ fontSize: 12 }} formatter={legendText} />
            <Bar name="Ingresos (+)" dataKey="total_ingresos" stackId="flujo" fill="var(--income)" radius={[2, 2, 0, 0]} isAnimationActive={false} cursor="pointer" />
            <Bar name="Gastos (−)" dataKey="gastosNeg" stackId="flujo" fill="url(#report-expense-hatch)" radius={[0, 0, 2, 2]} isAnimationActive={false} cursor="pointer" />
            <Line name="Saldo final" dataKey="saldo_final" stroke="var(--primary-soft)" strokeWidth={2} dot={{ r: 4, strokeWidth: 2, stroke: 'var(--surface)', fill: 'var(--primary-soft)' }} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>Evolución mensual en {moneda}</caption>
        <thead><tr><th>Mes</th><th>Ingresos</th><th>Gastos</th><th>Saldo final</th></tr></thead>
        <tbody>
          {puntos.map((p) => (
            <tr key={p.mes}>
              <td>{monthLabel(p.mes)}</td>
              <td>{money(p.total_ingresos)}</td>
              <td>{money(p.total_gastos)}</td>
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
