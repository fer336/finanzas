import { useState } from 'react';
import PropTypes from 'prop-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import apiServices from '../../../services/api';
import { useAmountVisibility } from '../../../contexts/AmountVisibilityContext';
import { useIsMobile } from '../../../hooks/use-mobile';
import ConfirmModal from '../common/ConfirmModal';
import { currentMonth, formatMoney } from '../reportes/reportFormat';
import PatrimonioItemDialog from './PatrimonioItemDialog';
import { currencyName, debtShare, lineSource } from './patrimonioLabels';

/**
 * ModernPatrimonioView — net worth: what you own minus what you owe, per currency,
 * as of the current month. The money of the month, savings goals, unpaid loans and
 * unpaid bills come from the app; everything else (a car, a house, a credit card
 * balance) is recorded here by hand and is the only part that can be edited.
 */

const QUERY_KEY = 'patrimonio';

const buttonBase =
  'inline-flex items-center justify-center gap-2 rounded-[6px] px-[15px] py-2 text-sm font-semibold transition-[background-color,border-color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-safe:hover:-translate-y-px';
const primaryButton = `${buttonBase} border border-[var(--primary-active)] bg-primary text-primary-foreground hover:bg-[var(--primary-hover)] active:bg-[var(--primary-active)]`;
const iconButton =
  'rounded-[6px] p-1.5 text-muted-foreground transition-colors duration-150 hover:bg-[var(--card-hover)] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function LedgerTable({ title, tipo, moneda, lines, total, emptyText, money, onEdit, onDelete }) {
  return (
    <table aria-label={`${title} en ${moneda}`} className="h-fit w-full self-start border-collapse text-sm">
      <caption className="mb-1 text-left text-[15px] font-semibold text-foreground">{title}</caption>
      <tbody>
        {lines.length === 0 && (
          <tr><td colSpan={3} className="border-t border-[var(--divider)] py-3 align-top text-[13.5px] italic text-muted-foreground">{emptyText}</td></tr>
        )}
        {lines.map((line) => (
          <tr key={`${line.origen}-${line.id ?? line.nombre}`} className="border-t border-[var(--divider)] align-top">
            <td className="py-2.5 pr-3">
              <span className="block text-foreground">{line.nombre}</span>
              <span className="block text-[12.5px] text-muted-foreground">{lineSource(line, tipo)}</span>
              {line.notas && <span className="block text-[12.5px] text-muted-foreground">{line.notas}</span>}
            </td>
            <td className="whitespace-nowrap py-2.5 text-right font-mono tabular-nums text-foreground">{money(line.monto)}</td>
            <td className="w-[62px] py-1.5 pl-1 text-right">
              {line.origen === 'manual' && (
                <span className="inline-flex">
                  <button type="button" aria-label={`Editar ${line.nombre}`} className={iconButton} onClick={() => onEdit(line, tipo)}>
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button type="button" aria-label={`Eliminar ${line.nombre}`} className={iconButton} onClick={() => onDelete(line)}>
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr className="border-t border-border">
          <th scope="row" className="py-2.5 pr-3 text-left text-[13px] font-semibold text-foreground">Total</th>
          <td className="whitespace-nowrap py-2.5 text-right font-mono font-semibold tabular-nums text-foreground">{money(total)}</td>
          <td aria-hidden="true" />
        </tr>
      </tfoot>
    </table>
  );
}

function CurrencyNetWorth({ data, formatAmount, isMobile, onEdit, onDelete }) {
  const { moneda } = data;
  const money = (amount) => formatMoney(amount, moneda, formatAmount);
  const share = debtShare(data.total_activos, data.total_pasivos);
  const negative = data.patrimonio_neto < 0;
  const name = currencyName(moneda);

  return (
    <section aria-label={`Patrimonio en ${name}`} className="rounded-[12px] border border-border bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-muted-foreground">Patrimonio neto en {name}</p>
          <p className={`mt-1 font-mono font-semibold tabular-nums leading-tight ${isMobile ? 'text-[28px]' : 'text-[36px]'} ${negative ? 'text-destructive' : 'text-foreground'}`}>
            {money(data.patrimonio_neto)}
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-x-8 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Tenés</dt>
          <dt className="text-muted-foreground">Debés</dt>
          <dd className="whitespace-nowrap font-mono tabular-nums text-foreground">{money(data.total_activos)}</dd>
          <dd className="whitespace-nowrap font-mono tabular-nums text-foreground">{money(data.total_pasivos)}</dd>
        </dl>
      </div>

      {share !== null && data.total_pasivos > 0 && (
        <div className="mt-5">
          <div
            role="meter"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.min(share, 100)}
            aria-label={`Lo que debés comparado con lo que tenés en ${moneda}`}
            className="h-2 overflow-hidden rounded-full bg-[var(--divider)]"
          >
            <div className="h-full rounded-full bg-destructive" style={{ width: `${Math.min(share, 100)}%` }} />
          </div>
          <p className="mt-1.5 text-[12.5px] text-muted-foreground">
            {share > 100
              ? 'Debés más de lo que tenés.'
              : `Lo que debés equivale al ${share}% de lo que tenés.`}
          </p>
        </div>
      )}

      <div className="mt-6 grid gap-6 md:grid-cols-2 md:gap-8">
        <LedgerTable
          title="Lo que tenés"
          tipo="activo"
          moneda={moneda}
          lines={data.activos}
          total={data.total_activos}
          emptyText={`No tenés bienes cargados en ${moneda}.`}
          money={money}
          onEdit={(line, tipo) => onEdit(line, tipo, moneda)}
          onDelete={onDelete}
        />
        <LedgerTable
          title="Lo que debés"
          tipo="pasivo"
          moneda={moneda}
          lines={data.pasivos}
          total={data.total_pasivos}
          emptyText={`No debés nada en ${moneda}.`}
          money={money}
          onEdit={(line, tipo) => onEdit(line, tipo, moneda)}
          onDelete={onDelete}
        />
      </div>
    </section>
  );
}

function LoadingState() {
  return (
    <div aria-busy="true" aria-label="Cargando patrimonio" className="space-y-4">
      {[0, 1].map((i) => <div key={i} className="h-56 animate-pulse rounded-[12px] border border-border bg-card" />)}
    </div>
  );
}

const ModernPatrimonioView = () => {
  const isMobile = useIsMobile();
  const { formatAmount } = useAmountVisibility();
  const queryClient = useQueryClient();
  const mes = currentMonth();
  const [editing, setEditing] = useState(null); // null: closed, {}: new item, item: edit
  const [deleting, setDeleting] = useState(null);

  const query = useQuery({
    queryKey: [QUERY_KEY, mes],
    queryFn: () => apiServices.patrimonioApi.get(mes),
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: [QUERY_KEY] });
  const saveMutation = useMutation({
    mutationFn: ({ id, payload }) => (id
      ? apiServices.patrimonioApi.updateItem(id, payload)
      : apiServices.patrimonioApi.createItem(payload)),
    onSuccess: () => { setEditing(null); refresh(); },
  });
  const deleteMutation = useMutation({
    mutationFn: (id) => apiServices.patrimonioApi.deleteItem(id),
    onSuccess: refresh,
  });

  const openNew = () => { saveMutation.reset(); setEditing({}); };
  const openEdit = (line, tipo, moneda) => {
    saveMutation.reset();
    setEditing({ id: line.id, tipo, nombre: line.nombre, categoria: line.categoria, moneda, monto: line.monto, notas: line.notas });
  };

  return (
    <div className="mx-auto w-full max-w-[1100px] space-y-6 px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className={`font-serif font-bold leading-none text-foreground ${isMobile ? 'text-[26px]' : 'text-[42px]'}`}>Patrimonio</h1>
          <p className="mt-2 max-w-[62ch] text-[14px] text-muted-foreground">
            Lo que tenés menos lo que debés, hoy. El dinero del mes, tus objetivos, préstamos y vencimientos
            impagos se calculan solos; el resto lo cargás vos.
          </p>
        </div>
        <button type="button" className={primaryButton} onClick={openNew}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Agregar bien o deuda
        </button>
      </header>

      {query.isPending && <LoadingState />}

      {query.isError && (
        <div role="alert" className="rounded-[12px] border border-border bg-card p-5 text-sm">
          <p className="font-medium text-foreground">No se pudo cargar tu patrimonio.</p>
          <button type="button" className="mt-2 text-[13px] font-semibold text-primary underline-offset-2 hover:underline" onClick={() => query.refetch()}>
            Reintentar
          </button>
        </div>
      )}

      {deleteMutation.isError && (
        <p role="alert" className="text-[13px] text-destructive">No se pudo eliminar. Probá de nuevo.</p>
      )}

      {query.isSuccess && query.data.monedas.map((data) => (
        <CurrencyNetWorth
          key={data.moneda}
          data={data}
          formatAmount={formatAmount}
          isMobile={isMobile}
          onEdit={openEdit}
          onDelete={setDeleting}
        />
      ))}

      <PatrimonioItemDialog
        open={editing !== null}
        item={editing?.id ? editing : null}
        onClose={() => setEditing(null)}
        onSave={(payload) => saveMutation.mutate({ id: editing?.id, payload })}
        saving={saveMutation.isPending}
        error={saveMutation.isError ? 'No se pudo guardar. Revisá los datos y probá de nuevo.' : null}
      />

      <ConfirmModal
        isOpen={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={() => { deleteMutation.mutate(deleting.id); setDeleting(null); }}
        title={deleting ? `¿Eliminar ${deleting.nombre}?` : ''}
        message="Se va a sacar de tu patrimonio. Esta acción no se puede deshacer."
        confirmText="Eliminar"
      />
    </div>
  );
};

LedgerTable.propTypes = {
  title: PropTypes.string.isRequired,
  tipo: PropTypes.oneOf(['activo', 'pasivo']).isRequired,
  moneda: PropTypes.string.isRequired,
  lines: PropTypes.arrayOf(PropTypes.object).isRequired,
  total: PropTypes.number.isRequired,
  emptyText: PropTypes.string.isRequired,
  money: PropTypes.func.isRequired,
  onEdit: PropTypes.func.isRequired,
  onDelete: PropTypes.func.isRequired,
};

CurrencyNetWorth.propTypes = {
  data: PropTypes.shape({
    moneda: PropTypes.string.isRequired,
    activos: PropTypes.array.isRequired,
    pasivos: PropTypes.array.isRequired,
    total_activos: PropTypes.number.isRequired,
    total_pasivos: PropTypes.number.isRequired,
    patrimonio_neto: PropTypes.number.isRequired,
  }).isRequired,
  formatAmount: PropTypes.func.isRequired,
  isMobile: PropTypes.bool,
  onEdit: PropTypes.func.isRequired,
  onDelete: PropTypes.func.isRequired,
};

export default ModernPatrimonioView;
