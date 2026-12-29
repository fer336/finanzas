import { useEffect, useId, useState } from 'react';
import PropTypes from 'prop-types';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { CATEGORIAS, MONEDAS } from './patrimonioLabels';

/**
 * Form to record or edit an asset or a liability by hand (a car, a house, a
 * credit card balance). Validates in place and hands a clean payload to onSave.
 */

const TIPOS = [
  { id: 'activo', label: 'Bien' },
  { id: 'pasivo', label: 'Deuda' },
];

const fieldClass =
  'w-full rounded-[6px] border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[invalid=true]:border-destructive';
const labelClass = 'mb-1.5 block text-[13px] font-medium text-foreground';
const errorClass = 'mt-1 text-[12.5px] text-destructive';
const buttonBase =
  'inline-flex items-center justify-center rounded-[6px] px-[15px] py-2 text-sm font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';

function initialForm(item) {
  return {
    tipo: item?.tipo || 'activo',
    nombre: item?.nombre || '',
    categoria: item?.categoria || CATEGORIAS[item?.tipo || 'activo'][0].id,
    moneda: item?.moneda || 'ARS',
    monto: item ? String(item.monto) : '',
    notas: item?.notas || '',
  };
}

function validate(form) {
  const errors = {};
  if (!form.nombre.trim()) errors.nombre = 'Poné un nombre.';
  const monto = Number(form.monto);
  if (form.monto === '' || !Number.isFinite(monto) || monto < 0) errors.monto = 'Poné un monto mayor o igual a cero.';
  return errors;
}

const PatrimonioItemDialog = ({ open, item, onClose, onSave, saving = false, error = null }) => {
  const [form, setForm] = useState(() => initialForm(item));
  const [errors, setErrors] = useState({});
  const ids = useId();

  useEffect(() => {
    if (open) {
      setForm(initialForm(item));
      setErrors({});
    }
  }, [open, item]);

  const set = (field) => (event) => setForm((prev) => ({ ...prev, [field]: event.target.value }));
  const setTipo = (tipo) => setForm((prev) => ({
    ...prev,
    tipo,
    // Categories differ between assets and debts: keep the current one only if it still applies.
    categoria: CATEGORIAS[tipo].some((c) => c.id === prev.categoria) ? prev.categoria : CATEGORIAS[tipo][0].id,
  }));

  const handleSubmit = (event) => {
    event.preventDefault();
    const found = validate(form);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    onSave({
      tipo: form.tipo,
      nombre: form.nombre.trim(),
      categoria: form.categoria,
      moneda: form.moneda,
      monto: Number(form.monto),
      notas: form.notas.trim() || null,
    });
  };

  const monedas = MONEDAS.includes(form.moneda) ? MONEDAS : [...MONEDAS, form.moneda];
  const title = item ? `Editar ${item.nombre}` : 'Agregar bien o deuda';

  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[9998] bg-[rgba(32,36,44,0.4)]" />
        <Dialog.Content
          className="fixed inset-x-0 bottom-0 z-[9999] max-h-[92dvh] overflow-y-auto rounded-t-[12px] border border-border bg-card p-5 text-foreground focus:outline-none sm:inset-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-[460px] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[12px]"
        >
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <Dialog.Title className="text-[18px] font-semibold">{title}</Dialog.Title>
              <Dialog.Description className="mt-1 text-[13px] text-muted-foreground">
                Cargá su valor de hoy. Podés actualizarlo cuando cambie.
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
            <fieldset>
              <legend className={labelClass}>¿Es algo que tenés o algo que debés?</legend>
              <div className="grid grid-cols-2 gap-1 rounded-[8px] border border-border bg-background p-1">
                {TIPOS.map((t) => (
                  <label
                    key={t.id}
                    className={`cursor-pointer rounded-[6px] px-3 py-1.5 text-center text-sm font-medium transition-colors duration-150 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ${
                      form.tipo === t.id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <input
                      type="radio"
                      name={`${ids}-tipo`}
                      value={t.id}
                      checked={form.tipo === t.id}
                      onChange={() => setTipo(t.id)}
                      className="sr-only"
                    />
                    {t.label}
                  </label>
                ))}
              </div>
            </fieldset>

            <div>
              <label htmlFor={`${ids}-nombre`} className={labelClass}>Nombre</label>
              <input
                id={`${ids}-nombre`}
                className={fieldClass}
                value={form.nombre}
                onChange={set('nombre')}
                maxLength={120}
                placeholder={form.tipo === 'activo' ? 'Ej.: Auto, plazo fijo' : 'Ej.: Tarjeta Visa'}
                aria-invalid={Boolean(errors.nombre)}
                aria-describedby={errors.nombre ? `${ids}-nombre-error` : undefined}
              />
              {errors.nombre && <p id={`${ids}-nombre-error`} className={errorClass}>{errors.nombre}</p>}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor={`${ids}-categoria`} className={labelClass}>Categoría</label>
                <select id={`${ids}-categoria`} className={fieldClass} value={form.categoria} onChange={set('categoria')}>
                  {CATEGORIAS[form.tipo].map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor={`${ids}-moneda`} className={labelClass}>Moneda</label>
                <select id={`${ids}-moneda`} className={fieldClass} value={form.moneda} onChange={set('moneda')}>
                  {monedas.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor={`${ids}-monto`} className={labelClass}>Monto</label>
              <input
                id={`${ids}-monto`}
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                className={`${fieldClass} font-mono tabular-nums`}
                value={form.monto}
                onChange={set('monto')}
                aria-invalid={Boolean(errors.monto)}
                aria-describedby={errors.monto ? `${ids}-monto-error` : undefined}
              />
              {errors.monto && <p id={`${ids}-monto-error`} className={errorClass}>{errors.monto}</p>}
            </div>

            <div>
              <label htmlFor={`${ids}-notas`} className={labelClass}>
                Notas <span className="font-normal text-muted-foreground">(opcional)</span>
              </label>
              <textarea id={`${ids}-notas`} rows={2} maxLength={1000} className={fieldClass} value={form.notas} onChange={set('notas')} />
            </div>

            {error && <p role="alert" className="text-[13px] text-destructive">{error}</p>}

            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={onClose} className={`${buttonBase} border border-border bg-secondary text-secondary-foreground hover:bg-[var(--card-hover)]`}>
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className={`${buttonBase} border border-[var(--primary-active)] bg-primary text-primary-foreground hover:bg-[var(--primary-hover)]`}
              >
                {saving ? 'Guardando…' : 'Guardar'}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};

PatrimonioItemDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  item: PropTypes.shape({
    id: PropTypes.string,
    tipo: PropTypes.oneOf(['activo', 'pasivo']),
    nombre: PropTypes.string,
    categoria: PropTypes.string,
    moneda: PropTypes.string,
    monto: PropTypes.number,
    notas: PropTypes.string,
  }),
  onClose: PropTypes.func.isRequired,
  onSave: PropTypes.func.isRequired,
  saving: PropTypes.bool,
  error: PropTypes.string,
};

export default PatrimonioItemDialog;
