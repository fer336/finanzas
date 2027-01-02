import { useEffect, useId, useState } from 'react';
import PropTypes from 'prop-types';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { Button } from '../../ui/button';
import { exchangeRateLabel } from './currencyExchange';

/**
 * Records money changed from one currency to another: what was given and what was
 * received. It moves both balances without counting as income or expense.
 */

const MONEDAS = ['ARS', 'USD', 'EUR'];

const fieldClass =
  'min-h-11 w-full rounded-[6px] border border-border bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[invalid=true]:border-destructive';
const labelClass = 'mb-1.5 block text-[13px] font-medium text-foreground';
const errorClass = 'mt-1 text-[12.5px] text-destructive';

function today() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

const initialForm = () => ({
  moneda_origen: 'USD', monto_origen: '', moneda_destino: 'ARS', monto_destino: '', fecha: today(), notas: '',
});

function validate(form) {
  const errors = {};
  if (!(Number(form.monto_origen) > 0)) errors.monto_origen = 'Poné cuánto entregaste.';
  if (!(Number(form.monto_destino) > 0)) errors.monto_destino = 'Poné cuánto recibiste.';
  if (form.moneda_origen === form.moneda_destino) errors.moneda_destino = 'Elegí dos monedas distintas.';
  if (!form.fecha) errors.fecha = 'Elegí la fecha.';
  return errors;
}

const CurrencyExchangeDialog = ({ open, onClose, onSave, saving = false, error = null }) => {
  const [form, setForm] = useState(initialForm);
  const [errors, setErrors] = useState({});
  const ids = useId();

  useEffect(() => {
    if (open) {
      setForm(initialForm());
      setErrors({});
    }
  }, [open]);

  const set = (field) => (event) => setForm((prev) => ({ ...prev, [field]: event.target.value }));

  const handleSubmit = (event) => {
    event.preventDefault();
    const found = validate(form);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    onSave({
      fecha: form.fecha,
      moneda_origen: form.moneda_origen,
      monto_origen: Number(form.monto_origen),
      moneda_destino: form.moneda_destino,
      monto_destino: Number(form.monto_destino),
      notas: form.notas.trim() || null,
    });
  };

  const rate = Object.keys(validate(form)).length === 0 ? exchangeRateLabel(form) : null;

  const errorProps = (field) => ({
    'aria-invalid': Boolean(errors[field]),
    'aria-describedby': errors[field] ? `${ids}-${field}-error` : undefined,
  });
  const fieldError = (field) => errors[field] && (
    <p id={`${ids}-${field}-error`} className={errorClass}>{errors[field]}</p>
  );
  const side = (legend, monedaField, montoField) => (
    <fieldset>
      <legend className={labelClass}>{legend}</legend>
      <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-2">
        <select aria-label={`${legend}: moneda`} className={fieldClass} value={form[monedaField]} onChange={set(monedaField)} {...errorProps(monedaField)}>
          {MONEDAS.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <input
          aria-label={`${legend}: monto`}
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          className={`${fieldClass} font-mono tabular-nums`}
          value={form[montoField]}
          onChange={set(montoField)}
          {...errorProps(montoField)}
        />
      </div>
      {fieldError(monedaField)}
      {fieldError(montoField)}
    </fieldset>
  );

  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[9998] bg-[rgba(32,36,44,0.4)]" />
        <Dialog.Content
          className="fixed inset-x-0 bottom-0 z-[9999] max-h-[92dvh] overflow-y-auto rounded-t-[12px] border border-border bg-card p-5 text-foreground focus:outline-none sm:inset-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-[440px] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[12px]"
        >
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <Dialog.Title className="text-[18px] font-semibold">Cambiar moneda</Dialog.Title>
              <Dialog.Description className="mt-1 text-[13px] text-muted-foreground">
                Ajusta el saldo de las dos monedas. No cuenta como ingreso ni como gasto.
              </Dialog.Description>
            </div>
            <Dialog.Close
              aria-label="Cerrar"
              className="rounded-[6px] p-1.5 text-muted-foreground hover:bg-[var(--card-hover)] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Dialog.Close>
          </div>

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {side('Entregaste', 'moneda_origen', 'monto_origen')}
            {side('Recibiste', 'moneda_destino', 'monto_destino')}
            {rate && <p className="font-mono text-[13px] text-muted-foreground">{rate}</p>}

            <div>
              <label htmlFor={`${ids}-fecha`} className={labelClass}>Fecha</label>
              <input id={`${ids}-fecha`} type="date" className={fieldClass} value={form.fecha} onChange={set('fecha')} {...errorProps('fecha')} />
              {fieldError('fecha')}
            </div>

            <div>
              <label htmlFor={`${ids}-notas`} className={labelClass}>
                Notas <span className="font-normal text-muted-foreground">(opcional)</span>
              </label>
              <input id={`${ids}-notas`} maxLength={1000} className={fieldClass} value={form.notas} onChange={set('notas')} />
            </div>

            {error && <p role="alert" className="text-[13px] text-destructive">{error}</p>}

            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>Cancelar</Button>
              <Button type="submit" className="min-h-11 hover:bg-primary/90" disabled={saving}>{saving ? 'Guardando…' : 'Guardar cambio'}</Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};

CurrencyExchangeDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSave: PropTypes.func.isRequired,
  saving: PropTypes.bool,
  error: PropTypes.string,
};

export default CurrencyExchangeDialog;
