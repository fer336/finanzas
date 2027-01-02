import { useState } from 'react';
import PropTypes from 'prop-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import apiServices from '../../../services/api';
import { useIsMobile } from '../../../hooks/use-mobile';
import MonthlyReportView from './MonthlyReportView';
import { currentMonth, shiftMonth } from './reportFormat';

const REPORT_KEY = 'reporteMensual';
const EVOLUTION_KEY = 'reporteEvolucion';

/**
 * Container for the monthly balance report: owns the selected month and
 * currency, fetches the report and the evolution, and runs close/reopen.
 * Defaults to the previous month, the one an accountant reviews and closes.
 */
const ModernReportesView = ({ onAddMovement }) => {
  const isMobile = useIsMobile();
  const queryClient = useQueryClient();
  const [mes, setMes] = useState(() => shiftMonth(currentMonth(), -1));
  const [actionError, setActionError] = useState(null);

  const reportQuery = useQuery({
    queryKey: [REPORT_KEY, mes],
    queryFn: () => apiServices.reportesMensualesApi.getMensual(mes),
  });
  const monedas = reportQuery.data?.monedas || [];
  // Pesos lead the report (and its evolution chart); other currencies follow below.
  const monedaActiva = monedas.some((m) => m.moneda === 'ARS') ? 'ARS' : monedas[0]?.moneda || 'ARS';

  const evolutionQuery = useQuery({
    queryKey: [EVOLUTION_KEY, mes, monedaActiva],
    queryFn: () => apiServices.reportesMensualesApi.getEvolucion(mes, monedaActiva, 12),
    enabled: reportQuery.isSuccess,
  });

  const onActionSuccess = (data) => {
    setActionError(null);
    queryClient.setQueryData([REPORT_KEY, mes], data);
    // Closing or reopening changes balances everywhere (dashboard, opening balances, other months)
    queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== REPORT_KEY || q.queryKey[1] !== mes });
  };
  const onActionError = (error) => setActionError(error?.message || 'No se pudo completar la acción.');

  const closeMutation = useMutation({
    mutationFn: (acumularSaldo) => apiServices.reportesMensualesApi.cerrar(mes, acumularSaldo),
    onSuccess: onActionSuccess,
    onError: onActionError,
  });
  const reopenMutation = useMutation({
    mutationFn: () => apiServices.reportesMensualesApi.reabrir(mes),
    onSuccess: onActionSuccess,
    onError: onActionError,
  });

  let status = 'success';
  if (reportQuery.isPending) status = 'loading';
  else if (reportQuery.isError) status = 'error';

  const handleExportPdf = async () => {
    const { exportarBalancePdf } = await import('./exportarBalancePdf');
    exportarBalancePdf({ report: reportQuery.data, primera: monedaActiva });
  };

  return (
    <MonthlyReportView
      mes={mes}
      moneda={monedaActiva}
      report={reportQuery.data || null}
      evolution={evolutionQuery.data}
      status={status}
      error={reportQuery.error?.message}
      actionError={actionError}
      busy={closeMutation.isPending || reopenMutation.isPending}
      isMobile={isMobile}
      onChangeMonth={(m) => { setActionError(null); setMes(m); }}
      onCloseMonth={(acumularSaldo) => closeMutation.mutateAsync(acumularSaldo).catch(() => {})}
      onReopenMonth={() => reopenMutation.mutate()}
      onExportPdf={handleExportPdf}
      onRetry={() => reportQuery.refetch()}
      onAddMovement={onAddMovement}
    />
  );
};

ModernReportesView.propTypes = {
  onAddMovement: PropTypes.func.isRequired,
};

export default ModernReportesView;
