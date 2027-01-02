import { Fragment } from 'react';
import PropTypes from 'prop-types';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Download, X } from 'lucide-react';
import { useAmountVisibility } from '../../../contexts/AmountVisibilityContext';
import { formatMoney, monthLabel, monthName, monthResult, percentLabel, savingsRate } from './reportFormat';

/**
 * BalanceReportViewer — the monthly balance report read on screen, before (or instead
 * of) downloading it. Same content and order as the PDF (exportarBalancePdf): every
 * currency balance up front, then per currency the month result, the month balance,
 * income and expenses by category with each movement, payment methods and due payments.
 * Rendered as HTML rather than an embedded PDF so it also reads on phones, where
 * browsers do not display PDFs inside a page.
 */

const CURRENCY_TITLES = { ARS: 'Pesos - ARS', USD: 'Dólares - USD' };

const captionClass = 'mb-2 text-left font-serif text-[17px] font-bold text-foreground';
const headClass = 'border-b border-border pb-1.5 text-[12px] font-medium text-muted-foreground';
const cellClass = 'py-1.5 align-top text-[13.5px] text-foreground';
const amountClass = 'whitespace-nowrap text-right tabular-nums';

const shortDate = (fecha) => String(fecha || '').split('-').reverse().slice(0, 2).join('/');
const fullDate = (fecha) => String(fecha || '').split('-').reverse().join('/');

function FigureTable({ caption, rows }) {
  return (
    <table className="w-full border-collapse">
      <caption className="sr-only">{caption}</caption>
      <tbody>
        {rows.map(({ label, value, strong }) => (
          <tr key={label} className={strong ? 'border-t border-[var(--border-strong)]' : ''}>
            <th scope="row" className={`${cellClass} text-left ${strong ? 'pt-2.5 text-[15px] font-semibold' : 'font-normal text-muted-foreground'}`}>
              {label}
            </th>
            <td className={`${cellClass} ${amountClass} ${strong ? 'pt-2.5 text-[15px] font-semibold' : ''}`}>{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

FigureTable.propTypes = {
  caption: PropTypes.string.isRequired,
  rows: PropTypes.arrayOf(PropTypes.shape({ label: PropTypes.string, value: PropTypes.string, strong: PropTypes.bool })).isRequired,
};

function BreakdownTable({ title, moneda, rows, emptyText, money, formatAmount, withMovements }) {
  return (
    <table className="mt-7 w-full border-collapse">
      <caption className={captionClass}>
        {title}
        <span className="sr-only"> en {moneda}</span>
      </caption>
      <thead>
        <tr>
          <th scope="col" className={`${headClass} text-left`}>Concepto</th>
          <th scope="col" className={`${headClass} text-right`}>Monto</th>
          <th scope="col" className={`${headClass} w-14 text-right`}>%</th>
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 && (
          <tr><td colSpan={3} className={`${cellClass} text-muted-foreground`}>{emptyText}</td></tr>
        )}
        {rows.map((row) => (
          <Fragment key={row.id || row.nombre}>
            <tr>
              <td className={`${cellClass} pt-2.5 font-medium`}>{row.nombre}</td>
              <td className={`${cellClass} ${amountClass} pt-2.5`}>{money(row.total)}</td>
              <td className={`${cellClass} ${amountClass} pt-2.5 text-muted-foreground`}>{percentLabel(row.porcentaje)}</td>
            </tr>
            {withMovements && (row.movimientos || []).map((m) => (
              <tr key={m.id} className="text-[12.5px] text-muted-foreground">
                <td className="py-0.5 pl-2 align-top sm:pl-4">
                  <span className="flex gap-2.5">
                    <span className="w-10 shrink-0 tabular-nums">{shortDate(m.fecha)}</span>
                    <span className="min-w-0 break-words">
                      {m.descripcion}
                      {m.convertido_de && (
                        <span className="block text-[12px]">
                          Convertido de {formatMoney(m.convertido_de.monto, m.convertido_de.moneda, formatAmount)} a {money(m.convertido_de.tasa)}
                        </span>
                      )}
                    </span>
                  </span>
                </td>
                <td className={`py-0.5 align-top ${amountClass}`}>{money(m.monto)}</td>
                <td aria-hidden="true" />
              </tr>
            ))}
          </Fragment>
        ))}
      </tbody>
    </table>
  );
}

BreakdownTable.propTypes = {
  title: PropTypes.string.isRequired,
  moneda: PropTypes.string.isRequired,
  rows: PropTypes.arrayOf(PropTypes.object).isRequired,
  emptyText: PropTypes.string.isRequired,
  money: PropTypes.func.isRequired,
  formatAmount: PropTypes.func.isRequired,
  withMovements: PropTypes.bool,
};

function CurrencySection({ resumen, titled, formatAmount }) {
  const { moneda } = resumen;
  const money = (value, opts) => formatMoney(value, moneda, formatAmount, opts);
  const tasa = savingsRate(resumen);
  const previo = resumen.comparacion_mes_anterior;
  const notes = [];
  if (tasa !== null && tasa !== undefined) notes.push(`Ahorro: ${percentLabel(tasa)} de los ingresos.`);
  if (previo) {
    notes.push(`En ${monthName(previo.mes)}: ${money(monthResult(previo), { sign: true })}`);
  }
  const vencimientos = resumen.vencimientos || [];
  const title = CURRENCY_TITLES[moneda] || moneda;

  const body = (
    <>
      <FigureTable
        caption={`Resultado del mes en ${moneda}`}
        rows={[
          { label: 'Ingresos', value: money(resumen.total_ingresos, { sign: true }) },
          { label: 'Gastos', value: money(-resumen.total_gastos, { sign: true }) },
          { label: 'Resultado del mes', value: money(monthResult(resumen), { sign: true }), strong: true },
        ]}
      />
      {notes.length > 0 && (
        <p className="mt-1.5 text-[12.5px] text-muted-foreground">{notes.join(' ')}</p>
      )}
      <div className="mt-5">
        <FigureTable
          caption={`Saldo del mes en ${moneda}`}
          rows={[
            { label: 'Saldo inicial del mes', value: money(resumen.saldo_inicial) },
            ...(resumen.cambios_neto ? [{ label: 'Cambios de moneda', value: money(resumen.cambios_neto, { sign: true }) }] : []),
            { label: 'Al terminar el mes', value: money(resumen.saldo_final) },
          ]}
        />
      </div>
      <BreakdownTable title="Ingresos por categoría" moneda={moneda} rows={resumen.ingresos_por_categoria || []} emptyText="Sin ingresos este mes." money={money} formatAmount={formatAmount} withMovements />
      <BreakdownTable title="Gastos por categoría" moneda={moneda} rows={resumen.gastos_por_categoria || []} emptyText="Sin gastos este mes." money={money} formatAmount={formatAmount} withMovements />
      <BreakdownTable title="Gastos por método de pago" moneda={moneda} rows={resumen.gastos_por_metodo_pago || []} emptyText="Sin gastos este mes." money={money} formatAmount={formatAmount} />
      <table className="mt-7 w-full border-collapse">
        <caption className={captionClass}>
          Vencimientos del mes
          <span className="sr-only"> en {moneda}</span>
        </caption>
        <thead>
          <tr>
            <th scope="col" className={`${headClass} text-left`}>Vencimiento</th>
            <th scope="col" className={`${headClass} text-left`}>Fecha</th>
            <th scope="col" className={`${headClass} text-right`}>Monto</th>
            <th scope="col" className={`${headClass} text-right`}>Estado</th>
          </tr>
        </thead>
        <tbody>
          {vencimientos.length === 0 && (
            <tr><td colSpan={4} className={`${cellClass} text-muted-foreground`}>Sin vencimientos en {moneda} este mes.</td></tr>
          )}
          {vencimientos.map((v) => (
            <tr key={v.id}>
              <td className={cellClass}>{v.nombre}</td>
              <td className={`${cellClass} tabular-nums text-muted-foreground`}>{fullDate(v.fecha_vencimiento)}</td>
              <td className={`${cellClass} ${amountClass}`}>{money(v.monto)}</td>
              <td className={`${cellClass} text-right`}>{v.estado === 'pagado' ? 'Pagado' : 'Pendiente'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {resumen.aportes_objetivos > 0 && (
        <p className="mt-4 text-[12.5px] text-muted-foreground">
          Aportado a objetivos: {money(resumen.aportes_objetivos)} (incluido en gastos).
        </p>
      )}
    </>
  );

  if (!titled) return body;
  return (
    <section aria-label={title} className="mt-10 border-t border-border pt-8 first:mt-0 first:border-t-0 first:pt-0">
      <h3 className="mb-4 font-serif text-[22px] font-bold text-foreground">{title}</h3>
      {body}
    </section>
  );
}

CurrencySection.propTypes = {
  resumen: PropTypes.object.isRequired,
  titled: PropTypes.bool,
  formatAmount: PropTypes.func.isRequired,
};

export default function BalanceReportViewer({ open, report, moneda = 'ARS', onClose, onDownload, generatedAt }) {
  const { formatAmount } = useAmountVisibility();
  if (!report) return null;
  const monedas = [...(report.monedas || [])].sort(
    (a, b) => Number(b.moneda === moneda) - Number(a.moneda === moneda),
  );
  const varias = monedas.length > 1;
  const title = `Balance de ${monthLabel(report.mes)}`;

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[9998] bg-black/70 motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed inset-0 z-[9999] flex flex-col bg-background focus:outline-none sm:inset-x-4 sm:inset-y-4 sm:mx-auto sm:max-w-[880px] sm:rounded-[12px] sm:border sm:border-border motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:fade-in-0 motion-safe:data-[state=open]:zoom-in-[0.98]"
        >
          <div className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-3 sm:px-6">
            <DialogPrimitive.Title className="min-w-0 flex-1 truncate text-[15px] font-semibold text-foreground">
              {title}
            </DialogPrimitive.Title>
            <button
              type="button"
              onClick={onDownload}
              aria-label="Descargar PDF"
              className="inline-flex items-center gap-2 rounded-[6px] border border-[var(--primary-active)] bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground transition-colors duration-150 hover:bg-[var(--primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span aria-hidden="true" className="sm:hidden">PDF</span>
              <span aria-hidden="true" className="hidden sm:inline">Descargar PDF</span>
            </button>
            <DialogPrimitive.Close
              aria-label="Cerrar vista previa"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] text-muted-foreground transition-colors duration-150 hover:bg-[var(--card-hover)] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </DialogPrimitive.Close>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto bg-[var(--muted)] px-3 py-4 sm:px-8 sm:py-8">
            <article className="mx-auto max-w-[760px] rounded-[10px] border border-border bg-card px-5 py-6 sm:px-12 sm:py-10">
              <header className="mb-7 border-b-2 border-primary pb-4">
                <div className="flex items-baseline justify-between gap-3 text-[12.5px] text-muted-foreground">
                  <span>Balance mensual</span>
                  <span>{report.estado === 'cerrado' ? 'Mes cerrado' : 'Mes abierto'}</span>
                </div>
                <p className="mt-2 font-serif text-[28px] font-bold leading-tight text-foreground sm:text-[32px]">
                  {varias ? monthLabel(report.mes) : `${monthLabel(report.mes)} - ${monedas[0]?.moneda}`}
                </p>
              </header>

              {varias && (
                <div className="mb-10">
                  <table className="w-full border-collapse">
                    <caption className={captionClass}>Saldo al terminar el mes</caption>
                    <tbody>
                      {monedas.map((m) => (
                        <tr key={m.moneda}>
                          <th scope="row" className={`${cellClass} text-left font-normal text-muted-foreground`}>{CURRENCY_TITLES[m.moneda] || m.moneda}</th>
                          <td className={`${cellClass} ${amountClass} font-semibold`}>{formatMoney(m.saldo_final, m.moneda, formatAmount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {monedas.map((m) => (
                <CurrencySection key={m.moneda} resumen={m} titled={varias} formatAmount={formatAmount} />
              ))}

              <footer className="mt-10 border-t border-border pt-3 text-[12px] text-muted-foreground">
                Generado el {(generatedAt || new Date()).toLocaleDateString('es-AR')}
              </footer>
            </article>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

BalanceReportViewer.propTypes = {
  open: PropTypes.bool.isRequired,
  report: PropTypes.object,
  moneda: PropTypes.string,
  onClose: PropTypes.func.isRequired,
  onDownload: PropTypes.func.isRequired,
  generatedAt: PropTypes.instanceOf(Date),
};
