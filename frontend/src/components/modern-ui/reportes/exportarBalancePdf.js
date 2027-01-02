import jsPDF from 'jspdf';
import { monthLabel, monthName, monthResult, percentLabel, savingsRate } from './reportFormat';

// Light print palette (DESIGN.md light theme). Helvetica in jsPDF only covers
// WinAnsi, so amounts use an ASCII minus sign.
const INK = [31, 31, 40];
const MUTED = [96, 96, 110];
const RULE = [210, 205, 195];
const PRIMARY = [87, 69, 130];

const PAGE = { width: 210, height: 297, margin: 18 };

export function formatPdfMoney(amount, moneda, { sign = false } = {}) {
  const value = Number(amount) || 0;
  const body = Math.abs(value).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  let prefix = value < 0 ? '-' : '';
  if (sign) prefix = value < 0 ? '-' : '+';
  return `${prefix}${moneda} ${body}`;
}

export function pdfFileName(mes, moneda) {
  return moneda ? `balance-${mes}-${moneda}.pdf` : `balance-${mes}.pdf`;
}

// Helvetica in jsPDF only draws WinAnsi (Latin-1): drop anything else (emoji, symbols)
// instead of printing garbage, and collapse the spaces left behind.
export function pdfSafe(value) {
  return Array.from(String(value ?? ''))
    .filter((ch) => ch.codePointAt(0) <= 0xff)
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

const CURRENCY_TITLES = { ARS: 'Pesos - ARS', USD: 'Dolares - USD' };

/**
 * Builds the monthly balance PDF with every currency of the report (`primera` first).
 * Returns the jsPDF document; saves it unless `save` is false (tests).
 */
export function exportarBalancePdf({ report, primera = 'ARS', generatedAt = new Date(), save = true }) {
  const pdf = new jsPDF('p', 'mm', 'a4');
  const { margin } = PAGE;
  const right = PAGE.width - margin;
  const monedas = [...(report.monedas || [])].sort(
    (a, b) => Number(b.moneda === primera) - Number(a.moneda === primera),
  );
  const varias = monedas.length > 1;
  let money = (v, opts) => formatPdfMoney(v, monedas[0]?.moneda || primera, opts);
  let y = margin;

  const ensureSpace = (needed) => {
    if (y + needed > PAGE.height - margin - 10) {
      pdf.addPage();
      y = margin;
    }
  };
  const text = (value, x, size, { bold = false, color = INK, align = 'left' } = {}) => {
    pdf.setFont('helvetica', bold ? 'bold' : 'normal');
    pdf.setFontSize(size);
    pdf.setTextColor(...color);
    pdf.text(pdfSafe(value), x, y, { align });
  };
  const rule = (weight = 0.2) => {
    pdf.setDrawColor(...RULE);
    pdf.setLineWidth(weight);
    pdf.line(margin, y, right, y);
  };

  // Header
  text('Balance mensual', margin, 10, { color: MUTED });
  text(report.estado === 'cerrado' ? 'Mes cerrado' : 'Mes abierto', right, 10, { color: MUTED, align: 'right' });
  y += 9;
  text(varias ? monthLabel(report.mes) : `${monthLabel(report.mes)} - ${monedas[0].moneda}`, margin, 20, { bold: true });
  y += 4;
  pdf.setDrawColor(...PRIMARY);
  pdf.setLineWidth(0.6);
  pdf.line(margin, y, right, y);
  y += 10;

  if (varias) {
    // Every balance up front, so pesos and dollars are read together.
    text('Saldo al terminar el mes', margin, 11, { bold: true });
    y += 7;
    for (const m of monedas) {
      text(CURRENCY_TITLES[m.moneda] || m.moneda, margin, 10, { color: MUTED });
      text(formatPdfMoney(m.saldo_final, m.moneda), right, 10, { align: 'right' });
      y += 6;
    }
    y += 6;
  }

  monedas.forEach((resumen, index) => {
    money = (v, opts) => formatPdfMoney(v, resumen.moneda, opts);
    if (varias) {
      if (index > 0) { pdf.addPage(); y = margin; }
      text(CURRENCY_TITLES[resumen.moneda] || resumen.moneda, margin, 15, { bold: true });
      y += 9;
    }
    section(resumen);
  });

  function section(resumen) {
  // Month result first: what came in, what went out and what was left.
  const rows = [
    ['Ingresos', money(resumen.total_ingresos, { sign: true })],
    ['Gastos', money(-resumen.total_gastos, { sign: true })],
  ];
  for (const [label, value] of rows) {
    text(label, margin, 11, { color: MUTED });
    text(value, right, 11, { align: 'right' });
    y += 7;
  }
  rule(0.4);
  y += 7;
  text('Resultado del mes', margin, 13, { bold: true });
  text(money(monthResult(resumen), { sign: true }), right, 13, { bold: true, align: 'right' });
  y += 6;
  const tasa = savingsRate(resumen);
  if (tasa !== null && tasa !== undefined) {
    text(`Ahorro: ${percentLabel(tasa)} de los ingresos`, margin, 9, { color: MUTED });
    y += 5;
  }
  const previo = resumen.comparacion_mes_anterior;
  if (previo) {
    const nombre = monthName(previo.mes);
    text(`${nombre.charAt(0).toUpperCase()}${nombre.slice(1)}: ${money(monthResult(previo), { sign: true })}`, margin, 9, { color: MUTED });
    y += 5;
  }
  y += 5;

  // Balance of the month (opening balance + movements), secondary.
  text('Saldo del mes', margin, 10, { bold: true });
  y += 6;
  const saldos = [
    ['Saldo inicial del mes', money(resumen.saldo_inicial)],
    ...(resumen.cambios_neto ? [['Cambios de moneda', money(resumen.cambios_neto, { sign: true })]] : []),
    ['Al terminar el mes', money(resumen.saldo_final)],
  ];
  for (const [label, value] of saldos) {
    text(label, margin, 9, { color: MUTED });
    text(value, right, 9, { align: 'right' });
    y += 5;
  }
  y += 8;

  const table = (title, columns, items, emptyText, details) => {
    ensureSpace(20);
    text(title, margin, 12, { bold: true });
    y += 6;
    columns.forEach((c) => text(c.label, c.x, 8, { color: MUTED, align: c.align }));
    y += 2;
    rule();
    y += 5;
    if (!items.length) {
      text(emptyText, margin, 9, { color: MUTED });
      y += 6;
    }
    for (const item of items) {
      ensureSpace(7);
      columns.forEach((c) => text(c.value(item), c.x, 9.5, { align: c.align }));
      y += 6;
      // Optional detail lines under the row (for example, what a category was spent on).
      for (const detail of details ? details(item) : []) {
        ensureSpace(5);
        detail.forEach((c) => text(c.value, c.x, 8, { color: MUTED, align: c.align }));
        y += 4.5;
      }
      if (details && details(item).length) y += 1.5;
    }
    y += 6;
  };

  const breakdown = [
    { label: 'Concepto', x: margin, value: (r) => r.nombre },
    { label: 'Monto', x: right - 22, align: 'right', value: (r) => money(r.total) },
    { label: '%', x: right, align: 'right', value: (r) => percentLabel(r.porcentaje) },
  ];
  const shorten = (value, max = 60) => (value.length > max ? `${value.slice(0, max - 3)}...` : value);
  const spentOn = (r) => (Array.isArray(r.movimientos) ? r.movimientos : []).flatMap((m) => {
    const line = [
      { x: margin + 4, value: String(m.fecha || '').split('-').reverse().slice(0, 2).join('/') },
      { x: margin + 18, value: shorten(pdfSafe(m.descripcion)) },
      { x: right - 22, align: 'right', value: money(m.monto) },
    ];
    if (!m.convertido_de) return [line];
    const { moneda, monto, tasa } = m.convertido_de;
    return [line, [{
      x: margin + 18,
      value: `Convertido de ${formatPdfMoney(monto, moneda)} a ${money(tasa)}`,
    }]];
  });
  table('Ingresos por categoría', breakdown, resumen.ingresos_por_categoria || [], 'Sin ingresos este mes.', spentOn);
  table('Gastos por categoría', breakdown, resumen.gastos_por_categoria || [], 'Sin gastos este mes.', spentOn);
  table('Gastos por método de pago', breakdown, resumen.gastos_por_metodo_pago || [], 'Sin gastos este mes.');
  table(
    'Vencimientos del mes',
    [
      { label: 'Vencimiento', x: margin, value: (v) => v.nombre },
      { label: 'Fecha', x: margin + 80, value: (v) => v.fecha_vencimiento.split('-').reverse().join('/') },
      { label: 'Monto', x: right - 26, align: 'right', value: (v) => money(v.monto) },
      { label: 'Estado', x: right, align: 'right', value: (v) => (v.estado === 'pagado' ? 'Pagado' : 'Pendiente') },
    ],
    resumen.vencimientos || [],
    `Sin vencimientos en ${resumen.moneda} este mes.`,
  );
  if (resumen.aportes_objetivos > 0) {
    ensureSpace(8);
    text(`Aportado a objetivos: ${money(resumen.aportes_objetivos)} (incluido en gastos).`, margin, 9, { color: MUTED });
    y += 6;
  }
  }

  // Footer on every page
  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    pdf.setPage(page);
    y = PAGE.height - 10;
    text(`Generado el ${generatedAt.toLocaleDateString('es-AR')}`, margin, 8, { color: MUTED });
    text(`Página ${page} de ${pages}`, right, 8, { color: MUTED, align: 'right' });
  }

  if (save) pdf.save(pdfFileName(report.mes, varias ? null : monedas[0]?.moneda));
  return pdf;
}
