const getCategoryIcon = (categoriaNombre) => {
  if (!categoriaNombre) return '💰';

  const icons = {
    'alimentos': '🛒',
    'transporte': '🚗',
    'entretenimiento': '🎬',
    'servicios': '💡',
    'salud': '💊',
    'restaurantes': '☕',
    'combustible': '⛽',
    'compras': '📦',
    'educacion': '📚',
    'hogar': '🏠',
    'viajes': '✈️',
    'tecnologia': '💻',
    'ropa': '👕',
    'deporte': '⚽',
    'mascotas': '🐾',
    'salario': '💰',
    'freelance': '💼',
    'inversiones': '📈'
  };

  return icons[categoriaNombre.toLowerCase()] || '💰';
};

const getCategoryColor = (tipo) => {
  return tipo === 'ingreso' ? 'bg-green-500 dark:bg-[var(--primary)]' : 'bg-red-500 dark:bg-[var(--destructive)]';
};

/** Movements as the API returns them → the shape the views use, newest first. */
export function normalizeTransactions(data) {
  const mapped = (Array.isArray(data) ? data : []).map((transaction) => {
    const categoriaObj = transaction.Categorias || transaction.categorias1 || transaction.categoria || null;
    const categoriaNombre = categoriaObj?.nombre || categoriaObj?.Nombre || transaction.categoria_nombre || 'Sin categoría';
    const metodoPagoObj = transaction.MetodosPago || transaction.metodos_pago1 || transaction.metodo_pago || null;
    const metodoPagoNombre = metodoPagoObj?.nombre || metodoPagoObj?.Nombre || 'Sin método';
    return {
      ...transaction,
      fecha: transaction.fecha_transaccion || transaction.fecha,
      categoria: categoriaNombre,
      metodoPago: metodoPagoNombre,
      icono: getCategoryIcon(categoriaNombre),
      color: getCategoryColor(transaction.tipo)
    };
  });

  return mapped.sort((a, b) => {
    const dateA = new Date(a.fecha_transaccion || a.fecha || a.created_at || 0).getTime();
    const dateB = new Date(b.fecha_transaccion || b.fecha || b.created_at || 0).getTime();
    return dateB - dateA;
  });
}
