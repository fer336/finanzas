import { useState } from 'react';
import PropTypes from 'prop-types';
import { Trash2 } from 'lucide-react';
import { Button } from '../../ui/button';
import { exchangeRateLabel } from './currencyExchange';

/** Exchanges of the period, apart from the movements because they are neither income nor expense. */
const CurrencyExchangeList = ({ cambios, formatAmount, onDelete, deleting = false, error = null }) => {
  const [confirmId, setConfirmId] = useState(null);
  if (cambios.length === 0) return null;

  const money = (moneda, monto) => {
    const decimals = Number.isInteger(monto) ? 0 : 2;
    return `${moneda} ${formatAmount(monto, { currency: false, decimals })}`;
  };

  return (
    <section aria-label="Cambios de moneda" className="mb-4 rounded-md border border-border bg-card px-3.5 py-3">
      <h2 className="text-sm font-semibold text-foreground">Cambios de moneda</h2>
      <p className="text-[12.5px] text-muted-foreground">Ya están en el saldo. No cuentan como ingreso ni como gasto.</p>
      <ul className="m-0 mt-2 list-none divide-y divide-border p-0">
        {cambios.map((c) => {
          const [, mm, dd] = c.fecha.split('-');
          const label = `${money(c.moneda_origen, c.monto_origen)} a ${money(c.moneda_destino, c.monto_destino)}`;
          return (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
              <div className="min-w-0">
                <p className="break-words font-mono text-[13.5px] font-semibold tabular-nums text-foreground">{label}</p>
                <p className="break-words text-[12.5px] text-muted-foreground">
                  {[`${dd}/${mm}`, exchangeRateLabel(c), c.notas].filter(Boolean).join(' · ')}
                </p>
              </div>
              {confirmId === c.id ? (
                <div className="flex items-center gap-2">
                  <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={() => setConfirmId(null)}>Cancelar</Button>
                  <Button type="button" variant="destructive" size="sm" className="min-h-11" disabled={deleting} onClick={() => onDelete(c.id)}>
                    Eliminar cambio
                  </Button>
                </div>
              ) : (
                <button
                  type="button"
                  aria-label={`Eliminar cambio de ${label}`}
                  onClick={() => setConfirmId(c.id)}
                  className="flex min-h-11 min-w-11 items-center justify-center rounded-md text-muted-foreground hover:bg-card-hover hover:text-destructive focus-visible:outline focus-visible:outline-ring"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {error && <p role="alert" className="mt-1 text-[13px] text-destructive">{error}</p>}
    </section>
  );
};

CurrencyExchangeList.propTypes = {
  cambios: PropTypes.arrayOf(PropTypes.shape({
    id: PropTypes.string.isRequired,
    fecha: PropTypes.string.isRequired,
    moneda_origen: PropTypes.string.isRequired,
    monto_origen: PropTypes.number.isRequired,
    moneda_destino: PropTypes.string.isRequired,
    monto_destino: PropTypes.number.isRequired,
    notas: PropTypes.string,
  })).isRequired,
  formatAmount: PropTypes.func.isRequired,
  onDelete: PropTypes.func.isRequired,
  deleting: PropTypes.bool,
  error: PropTypes.string,
};

export default CurrencyExchangeList;
