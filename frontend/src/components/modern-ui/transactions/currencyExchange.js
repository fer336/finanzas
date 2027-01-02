/** Rate of an exchange as people quote it: pesos per foreign unit, e.g. "1 USD = ARS 1.700". */
export function exchangeRateLabel({ moneda_origen, monto_origen, moneda_destino, monto_destino }) {
  const given = Number(monto_origen);
  const received = Number(monto_destino);
  if (!(given > 0) || !(received > 0)) return null;
  const quoteGiven = moneda_origen === 'ARS';
  const [base, quote, rate] = quoteGiven
    ? [moneda_destino, moneda_origen, given / received]
    : [moneda_origen, moneda_destino, received / given];
  return `1 ${base} = ${quote} ${rate.toLocaleString('es-AR', { maximumFractionDigits: 2 })}`;
}
