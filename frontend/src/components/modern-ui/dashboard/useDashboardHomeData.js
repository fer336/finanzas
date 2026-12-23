import { useMemo } from 'react';
import { useAmountVisibility } from '../../../contexts/AmountVisibilityContext';
import {
  PENDING_PAYMENT_STATUS,
  compareLocalDateOnly,
  derivePendingPaymentStatus,
  formatLocalDateDisplay,
  getSecondDueDateValue,
  normalizePendingPaymentDueDates,
  parseLocalDateOnly,
} from '../../../utils/pendingPaymentStatus';

/**
 * Derivación de datos para la vista "Inicio" (tema Kanagawa), compartida entre
 * ModernDashboard (desktop) y MobileDashboardHome (mobile) — ver
 * design_handoff_rediseno_papel/README.md sección "2. Inicio (dashboard)".
 *
 * Es presentación pura: no hace fetch, solo agrupa/formatea lo que ya llega
 * en `transactions` / `pendingPayments` / `dollarQuotes` (hooks de
 * useFinancialData.js, sin tocar).
 */

const CATEGORY_PALETTE = [
  'var(--category-food)',
  'var(--category-education)',
  'var(--category-services)',
  'var(--category-sport)',
  'var(--category-transport)',
  'var(--category-various)',
  'var(--category-other)',
  'var(--category-cleaning)',
  'var(--category-finance)',
  'var(--category-health)',
];

const CATEGORY_COLOR_BY_NAME = [
  { match: ['comida', 'alimento', 'restaurante', 'supermercado'], color: 'var(--category-food)' },
  { match: ['educacion', 'educación', 'curso'], color: 'var(--category-education)' },
  { match: ['servicio', 'luz', 'gas', 'internet'], color: 'var(--category-services)' },
  { match: ['deporte', 'gimnasio'], color: 'var(--category-sport)' },
  { match: ['transporte', 'combustible', 'nafta'], color: 'var(--category-transport)' },
  { match: ['varias', 'varios'], color: 'var(--category-various)' },
  { match: ['otro'], color: 'var(--category-other)' },
  { match: ['cuidado', 'limpieza'], color: 'var(--category-cleaning)' },
  { match: ['deuda', 'finanza', 'prestamo', 'préstamo'], color: 'var(--category-finance)' },
  { match: ['salud', 'medicina', 'farmacia'], color: 'var(--category-health)' },
];

const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

function getCategoryColor(index, name = '') {
  const normalizedName = name.toLowerCase();
  const matched = CATEGORY_COLOR_BY_NAME.find(({ match }) => match.some((term) => normalizedName.includes(term)));
  if (matched) return matched.color;

  return CATEGORY_PALETTE[index % CATEGORY_PALETTE.length];
}

function getTransactionAmount(t) {
  return Math.abs(parseFloat(t.monto_ars ?? t.monto ?? 0));
}

// Peso totals only include peso transactions: amounts kept in another
// currency (for example USD) live in their own cash balance.
function isPesoTransaction(t) {
  return !t.moneda || String(t.moneda).toUpperCase() === 'ARS';
}

function getTransactionDate(t) {
  const raw = t.fecha_transaccion || t.fecha || t.created_at;
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

function getPrestamoDate(p) {
  const raw = p.fecha_vencimiento || p.FechaVencimiento || p.fechavencimiento || p.Fechavencimiento;
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

function mesActualStr() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function useDashboardHomeData({
  transactions = [],
  pendingPayments = [],
  prestamos = [],
  dollarQuotes,
  balanceNeto: balanceNetoOverride = null,
  balanceDisponible: balanceDisponibleOverride = null,
  apartadoObjetivos: apartadoObjetivosOverride = null,
  balanceUsd = null,
  mes = mesActualStr(),
}) {
  const { formatAmount } = useAmountVisibility();

  // Derived data scans every transaction; recompute only when an input changes.
  return useMemo(() => {
    // ── Período: mes seleccionado por el usuario en Inicio (selector de mes,
    // default: mes calendario actual) ─────────────────────────────────────────
    const [anioStr, mesStr] = mes.split('-');
    const currentYear = parseInt(anioStr, 10);
    const currentMonth = parseInt(mesStr, 10) - 1;
    const periodoLabel = mes;
    const tituloMes = `${MESES[currentMonth].replace(/^./, (c) => c.toUpperCase())} ${currentYear}`;

    const esDelMes = (t) => {
      const fecha = getTransactionDate(t);
      return fecha && fecha.getMonth() === currentMonth && fecha.getFullYear() === currentYear;
    };
    const pesoTransactions = transactions.filter(isPesoTransaction);
    const movimientosDelMes = pesoTransactions.filter(esDelMes);
    const ingresosDelMes = movimientosDelMes.filter((t) => t.tipo === 'ingreso');
    const gastosDelMes = movimientosDelMes.filter((t) => t.tipo === 'gasto');
    const totalIngresos = ingresosDelMes.reduce((sum, t) => sum + getTransactionAmount(t), 0);
    const totalGastos = gastosDelMes.reduce((sum, t) => sum + getTransactionAmount(t), 0);
    const resultadoMes = totalIngresos - totalGastos;
    const ratioGastosIngresos = totalIngresos > 0 ? Math.round((totalGastos / totalIngresos) * 100) : null;

    const veredicto = (() => {
      if (totalIngresos === 0 && totalGastos === 0) return 'Sin movimientos registrados en este período.';
      if (ratioGastosIngresos === null) {
        return `Gastos del mes: ${formatAmount(totalGastos, { decimals: 0 })}, sin ingresos registrados todavía.`;
      }
      if (ratioGastosIngresos > 100) {
        return `El mes viene ajustado: los gastos consumen el ${ratioGastosIngresos}% de los ingresos.`;
      }
      if (ratioGastosIngresos >= 80) {
        return `Mes ajustado: los gastos representan el ${ratioGastosIngresos}% de los ingresos.`;
      }
      return `Balance controlado: los gastos representan el ${ratioGastosIngresos}% de los ingresos.`;
    })();

    // ── Balance neto: dinero real que debería tener, mes a mes (ancla de
    // balance-inicial + ingresos - gastos desde ahí, calculado en el backend
    // vía /api/v1/balance-inicial/neto). Mientras esa consulta resuelve o si
    // falla, se usa como fallback la suma naive de lo ya cargado en memoria
    // (no contempla balance inicial, pero evita una pantalla vacía) ──────────
    const saldoEstimadoFallback = pesoTransactions.reduce((sum, t) => {
      const monto = getTransactionAmount(t);
      return sum + (t.tipo === 'ingreso' ? monto : -monto);
    }, 0);
    const balanceNeto = typeof balanceNetoOverride === 'number' ? balanceNetoOverride : saldoEstimadoFallback;
    // Apartado en objetivos: plata ya asignada a un objetivo de ahorro (no
    // generó un gasto real, pero tampoco está disponible para gastar) — ver
    // GET /balance-inicial/neto → apartado_objetivos / balance_disponible.
    const apartadoObjetivos = typeof apartadoObjetivosOverride === 'number' ? apartadoObjetivosOverride : 0;
    const balanceDisponible = typeof balanceDisponibleOverride === 'number'
      ? balanceDisponibleOverride
      : balanceNeto - apartadoObjetivos;
    const blueQuote = Array.isArray(dollarQuotes) ? dollarQuotes.find((q) => q.casa === 'blue') : null;
    const usdRate = blueQuote?.venta ? parseFloat(blueQuote.venta) : null;
    const usdEquivalent = usdRate
      ? `≈ USD ${Math.round(balanceDisponible / usdRate).toLocaleString('es-AR')}`
      : '≈ USD —';
    const cajaUsd = typeof balanceUsd === 'number'
      ? `Caja en USD: US$ ${formatAmount(balanceUsd, { decimals: 0, currency: false })}`
      : null;

    const kpis = [
      {
        key: 'ingresos',
        label: 'Ingresos',
        borderColor: 'var(--success)',
        valueColor: 'var(--success)',
        value: formatAmount(totalIngresos, { decimals: 0 }),
        subtext: `${ingresosDelMes.length} entrada${ingresosDelMes.length === 1 ? '' : 's'}`,
      },
      {
        key: 'gastos',
        label: 'Gastos',
        borderColor: 'var(--destructive)',
        valueColor: 'var(--destructive)',
        value: formatAmount(totalGastos, { decimals: 0 }),
        subtext: `${gastosDelMes.length} movimiento${gastosDelMes.length === 1 ? '' : 's'}`,
      },
      {
        key: 'resultado',
        label: 'Resultado del mes',
        borderColor: 'var(--result-positive)',
        valueColor: resultadoMes >= 0 ? 'var(--success)' : 'var(--destructive)',
        value: resultadoMes < 0
          ? `− ${formatAmount(Math.abs(resultadoMes), { decimals: 0 })}`
          : formatAmount(resultadoMes, { decimals: 0 }),
        subtext: resultadoMes < 0
          ? `gastos ${ratioGastosIngresos}% de ingresos`
          : `${movimientosDelMes.length} movimiento${movimientosDelMes.length === 1 ? '' : 's'} en el mes`,
      },
    ];

    // ── Movimientos recientes (últimos 5 DEL MES seleccionado; `transactions`
    // ya viene ordenado desc por fecha desde ModernMissionControl) ───────────
    const movimientosRecientes = transactions.filter(esDelMes).slice(0, 5).map((t) => {
      const fecha = getTransactionDate(t);
      const esIngreso = t.tipo === 'ingreso';
      const montoTexto = isPesoTransaction(t)
        ? formatAmount(getTransactionAmount(t), { decimals: 0 })
        : `${String(t.moneda).toUpperCase()} ${formatAmount(Math.abs(parseFloat(t.monto ?? 0)), { decimals: 0, currency: false })}`;
      return {
        id: t.id ?? t.Id,
        fechaMMDD: fecha
          ? `${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`
          : '—',
        descripcion: t.descripcion || 'Sin descripción',
        categoria: t.categoria || 'Sin categoría',
        esIngreso,
        montoFormatted: `${esIngreso ? '+' : '−'} ${montoTexto}`,
      };
    });

    // ── Gastos e ingresos por categoría (donut) ───────────────────────────────
    function agruparPorCategoria(movimientos) {
      const totales = {};
      movimientos.forEach((t) => {
        const nombre = t.categoria || 'Sin categoría';
        totales[nombre] = (totales[nombre] || 0) + getTransactionAmount(t);
      });
      const total = Object.values(totales).reduce((a, b) => a + b, 0);
      return Object.entries(totales)
        .sort((a, b) => b[1] - a[1])
        .map(([nombre, monto], index) => ({
          nombre,
          monto,
          pct: total > 0 ? Math.round((monto / total) * 100) : 0,
          color: getCategoryColor(index, nombre),
        }));
    }

    const categoriasOrdenadas = agruparPorCategoria(gastosDelMes);
    const categoriasIngresosOrdenadas = agruparPorCategoria(ingresosDelMes);

    // ── Evolución mensual (últimos 6 meses, ingresos vs gastos) ──────────────
    const evolucionMensual = (() => {
      const meses = [];
      for (let i = 5; i >= 0; i -= 1) {
        const d = new Date(currentYear, currentMonth - i, 1);
        meses.push({ year: d.getFullYear(), month: d.getMonth(), label: MESES[d.getMonth()].slice(0, 3) });
      }
      return meses.map(({ year, month, label }) => {
        const delMes = pesoTransactions.filter((t) => {
          const fecha = getTransactionDate(t);
          return fecha && fecha.getMonth() === month && fecha.getFullYear() === year;
        });
        const ingresos = delMes.filter((t) => t.tipo === 'ingreso').reduce((sum, t) => sum + getTransactionAmount(t), 0);
        const gastos = delMes.filter((t) => t.tipo === 'gasto').reduce((sum, t) => sum + getTransactionAmount(t), 0);
        return { mes: label, ingresos, gastos };
      });
    })();

    // ── Aviso vencimientos ────────────────────────────────────────────────────
    const pendientesActivos = pendingPayments
      .map((p) => {
        const estado = (p.estado ?? p.Estado ?? 'pendiente').toString().toLowerCase();
        const fechaVencimiento = p.fecha_vencimiento ?? p.FechaVencimiento ?? p.fechavencimiento ?? p.Fechavencimiento ?? null;
        const { firstDueDate, secondDueDate } = normalizePendingPaymentDueDates({
          ...p,
          fechavencimiento: fechaVencimiento,
          segunda_fecha_vencimiento: getSecondDueDateValue(p),
        });
        const temporalStatus = derivePendingPaymentStatus({
          ...p,
          estado,
          fechavencimiento: firstDueDate,
          segunda_fecha_vencimiento: secondDueDate,
        });
        return {
          id: p.id ?? p.Id,
          nombre: p.nombre || p.Nombre || p.descripcion || p.Descripcion || 'Sin nombre',
          monto: parseFloat(p.monto ?? p.Monto ?? 0),
          fechaVencimiento: firstDueDate,
          segundaFechaVencimiento: secondDueDate,
          temporalStatus,
          pagado: estado === 'pagado' || estado === 'true' || p.pagada === true,
        };
      })
      .filter((p) => !p.pagado);

    const totalPendiente = pendientesActivos.reduce((sum, p) => sum + p.monto, 0);

    const proximoVencimiento = pendientesActivos
      .filter((p) => p.temporalStatus === PENDING_PAYMENT_STATUS.PENDING)
      .filter((p) => p.fechaVencimiento && p.fechaVencimiento !== 'a confirmar')
      .map((p) => ({ ...p, fechaObj: parseLocalDateOnly(p.fechaVencimiento) }))
      .filter((p) => p.fechaObj)
      .sort((a, b) => compareLocalDateOnly(a.fechaVencimiento, b.fechaVencimiento))[0];

    const proximoVencimientoLabel = proximoVencimiento
      ? formatLocalDateDisplay(proximoVencimiento.fechaVencimiento, 'es-AR', { day: 'numeric', month: 'long' })
      : null;

    // ── Aviso préstamos ───────────────────────────────────────────────────────
    const prestamosActivos = prestamos
      .map((p) => {
        const estado = (p.estado ?? p.Estado ?? 'pendiente').toString().toLowerCase();
        const fechaObj = getPrestamoDate(p);
        return {
          id: p.id ?? p.Id,
          nombre: p.nombre_fuente || p.NombreFuente || p.fuente || 'Sin nombre',
          montoPrestado: parseFloat(p.monto_prestado ?? p.MontoPrestado ?? 0),
          montoADevolver: parseFloat(p.monto_a_devolver ?? p.MontoADevolver ?? p.monto_prestado ?? p.MontoPrestado ?? 0),
          fechaVencimiento: p.fecha_vencimiento || p.FechaVencimiento || p.fechavencimiento || p.Fechavencimiento || null,
          fechaObj,
          pagado: estado === 'pagado' || estado === 'true' || p.pagado === true,
        };
      })
      .filter((p) => !p.pagado);

    const totalPrestamosADevolver = prestamosActivos.reduce((sum, p) => sum + p.montoADevolver, 0);

    const proximoPrestamo = prestamosActivos
      .filter((p) => p.fechaObj)
      .sort((a, b) => a.fechaObj - b.fechaObj)[0];

    const proximoPrestamoLabel = proximoPrestamo
      ? proximoPrestamo.fechaObj.toLocaleDateString('es-AR', { day: 'numeric', month: 'long' })
      : null;

    return {
      formatAmount,
      periodoLabel,
      tituloMes,
      veredicto,
      balanceNeto,
      balanceDisponible,
      apartadoObjetivos,
      usdEquivalent,
      cajaUsd,
      kpis,
      resultadoMes,
      movimientosRecientes,
      categoriasOrdenadas,
      categoriasIngresosOrdenadas,
      evolucionMensual,
      totalPendiente,
      pendientesActivos,
      proximoVencimiento,
      proximoVencimientoLabel,
      prestamosActivos,
      totalPrestamosADevolver,
      proximoPrestamo,
      proximoPrestamoLabel,
    };
  }, [transactions, pendingPayments, prestamos, dollarQuotes, balanceNetoOverride, balanceDisponibleOverride, apartadoObjetivosOverride, balanceUsd, mes, formatAmount]);
}

export default useDashboardHomeData;
