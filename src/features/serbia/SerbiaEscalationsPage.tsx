import React, { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { adminApi } from '../../api/endpoints/adminApi';
import { createScopedQueryKey, createScopedQueryPrefix } from '../../api/client/queryKeys';
import type { EscalationTaskRecord } from '../../api/contracts/types';
import { OwButton } from '../../design-system/components/OwButton';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwStatusChip } from '../../design-system/components/OwStatusChip';
import { OW09_SPACE } from '../../design-system/tokens/ow09Tokens';
import { useNotification } from '../../shared/feedback/NotificationContext';
import { OwConfirmDialog } from '../../shared/overlays/OwConfirmDialog';
import { OwDataTable, type OwTableColumn } from '../../shared/tables/OwDataTable';
import { paginateRows } from '../../shared/tables/pagination';
import { useLocalization } from '../../localization/LocalizationContext';
import { resolveLocalizedErrorMessage } from '../../localization/errorMessages';
import { formatStatusLabel } from '../../utilities/formatters';
import { useAuth } from '../authentication/AuthContext';
import { canPerformAction } from '../authentication/permissions';
import { getAgingLabel, getAgingTone } from './SerbiaDashboardPage';

/**
 * SC41 — Dedicated Server-Derived Aging, Reminders & Escalations Register (A53 / A54 — ADM-61–ADM-63).
 * UI never runs its own timer/reminder scheduler.
 */
export const SerbiaEscalationsPage: React.FC = () => {
  const { t, locale, formatDate, formatDateTime } = useLocalization();
  const { session } = useAuth();
  const { notify } = useNotification();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [agingBand, setAgingBand] = useState('ALL');
  const [ackFilter, setAckFilter] = useState<'ALL' | 'OPEN' | 'ACKNOWLEDGED'>('ALL');
  const [page, setPage] = useState(0);
  const [ackTarget, setAckTarget] = useState<EscalationTaskRecord | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: createScopedQueryKey(session, 'serbia', 'escalations', agingBand, ackFilter, locale),
    queryFn: () => adminApi.getEscalations({ agingBand, acknowledged: ackFilter, locale }),
    enabled: Boolean(session),
  });

  const rows = useMemo(() => {
    const items = data?.data ?? [];
    return [...items].sort((a, b) => b.ageDays - a.ageDays);
  }, [data]);

  const pagedRows = useMemo(() => paginateRows(rows, page, 10), [rows, page]);

  const ackMutation = useMutation({
    mutationFn: (note: string) => {
      if (!ackTarget || !session) throw new Error('Escalation task and session required.');
      return adminApi.acknowledgeEscalation({
        taskId: ackTarget.taskId,
        expectedRevision: ackTarget.revision,
        note,
        actor: session,
      });
    },
    onSuccess: (res) => {
      setAckTarget(null);
      queryClient.invalidateQueries({
        queryKey: createScopedQueryPrefix(session, 'serbia', 'escalations'),
      });
      queryClient.invalidateQueries({
        queryKey: createScopedQueryPrefix(session, 'serbia', 'queue'),
      });
      queryClient.invalidateQueries({
        queryKey: createScopedQueryPrefix(session, 'administration', 'overview'),
      });
      notify(`Escalation ${res.data?.taskId ?? ''} acknowledged.`, 'success');
    },
    onError: (err) => {
      notify(resolveLocalizedErrorMessage(err, t), 'error');
    },
  });

  const canAck = canPerformAction({
    session,
    action: 'RS_ACK_ESCALATION',
    requiredOffice: 'GLOBAL',
  });

  const columns = useMemo<OwTableColumn<EscalationTaskRecord>[]>(
    () => [
      {
        id: 'ref',
        label: t('rsColClientRef'),
        minWidth: 150,
        render: (row) => (
          <Box>
            <Typography variant="subtitle1" className="tabular-nums" sx={{ whiteSpace: 'nowrap' }}>
              {row.clientReference}
            </Typography>
            <Typography variant="body2" className="tabular-nums">
              {row.calendarVersion ?? `Due ${formatDate(row.dueAt, 'Europe/Belgrade')}`} · Rev {row.revision}
            </Typography>
          </Box>
        ),
      },
      {
        id: 'applicant',
        label: t('rsColApplicant'),
        minWidth: 140,
        render: (row) => <Typography variant="body1">{row.applicantName ?? '—'}</Typography>,
      },
      {
        id: 'received',
        label: t('rsColReceived'),
        minWidth: 130,
        hideOnMobile: true,
        render: (row) => (
          <Typography variant="body2" className="tabular-nums">
            {formatDate(row.firstReceiptAt, 'Europe/Belgrade')}
          </Typography>
        ),
      },
      {
        id: 'aging',
        label: t('rsColAgeBand'),
        minWidth: 160,
        render: (row) => (
          <OwStatusChip
            label={getAgingLabel(row.agingBand, row.ageDays, locale)}
            tone={getAgingTone(row.agingBand)}
            size="compact"
          />
        ),
      },
      {
        id: 'ackStatus',
        label: 'Acknowledgement',
        minWidth: 165,
        render: (row) =>
          row.acknowledged ? (
            <Box>
              <OwStatusChip label="Acknowledged" tone="success" size="compact" />
              {row.acknowledgedBy && (
                <Typography variant="body2" sx={{ mt: 0.5 }}>
                  {row.acknowledgedBy} ·{' '}
                  {row.acknowledgedAt ? formatDateTime(row.acknowledgedAt, 'Europe/Belgrade') : ''}
                </Typography>
              )}
            </Box>
          ) : (
            <OwStatusChip label="Action required" tone="danger" size="compact" />
          ),
      },
      {
        id: 'status',
        label: t('rsColStatus'),
        minWidth: 135,
        hideOnMobile: true,
        render: (row) => (
          <OwStatusChip
            label={formatStatusLabel(row.status, locale)}
            tone={row.status === 'REPORT_RELEASED' ? 'success' : 'neutral'}
            size="compact"
          />
        ),
      },
      {
        id: 'actions',
        label: t('bdColAction'),
        align: 'right',
        minWidth: 220,
        render: (row) => (
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1.5, flexWrap: 'wrap' }}>
            {!row.acknowledged && canAck && row.allowedActions?.includes('A54') && (
              <OwButton
                intent="primary"
                sx={{ px: 2 }}
                onClick={(e) => {
                  e.stopPropagation();
                  setAckTarget(row);
                }}
              >
                {t('rsAcknowledgeEscalation')}
              </OwButton>
            )}
            <OwButton
              intent="secondary"
              sx={{ px: 2 }}
              onClick={(e) => {
                e.stopPropagation();
                navigate(`/serbia/cases/${row.caseId}`);
              }}
            >
              {t('viewDetails')}
            </OwButton>
          </Box>
        ),
      },
    ],
    [canAck, formatDate, formatDateTime, locale, navigate, t],
  );

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: OW09_SPACE.sectionGap }}>
      <OwPageHeader
        title={t('rsEscalationsTitle')}
        subtitle={t('rsEscalationsSubtitle')}
        breadcrumbs={[
          { label: t('workspaceSerbia'), to: '/serbia' },
          { label: t('navRsEscalations') },
        ]}
        disableBottomMargin
      />

      <Alert severity="info">
        Server-derived policy bands (Europe/Belgrade calendar): Days 1–9 yellow warning · Days 10–14 orange working-day reminder · Days 15–30 red 3-working-hour reminder · Day 31+ Admin escalation. Reminders stop upon committed decision.
      </Alert>

      <OwDataTable
        title={t('tableEscalationsTitle')}
        countLabel={locale === 'en' && rows.length === 1 ? '1 case' : `${rows.length} ${t('casesCountLabel')}`}
        rows={pagedRows.items}
        columns={columns}
        getRowId={(row) => row.taskId}
        totalCount={rows.length}
        page={pagedRows.safePage}
        rowsPerPage={10}
        onPageChange={setPage}
        loading={isLoading}
        error={error ? resolveLocalizedErrorMessage(error, t) : null}
        onRetry={() => refetch()}
        hasActiveFilters={agingBand !== 'ALL' || ackFilter !== 'ALL'}
        onResetFilters={() => {
          setAgingBand('ALL');
          setAckFilter('ALL');
          setPage(0);
        }}
        filters={[
          {
            id: 'esc-filter-band',
            label: t('rsColAgeBand'),
            value: agingBand,
            onChange: (val) => {
              setAgingBand(val);
              setPage(0);
            },
            minWidth: 190,
            options: [
              { value: 'ALL', label: 'All escalation bands' },
              { value: 'RED_15_30', label: 'Days 15–30 (Red)' },
              { value: 'ESCALATED_31_PLUS', label: 'Day 31+ (Escalated)' },
            ],
          },
          {
            id: 'esc-filter-ack',
            label: 'Acknowledgement state',
            value: ackFilter,
            onChange: (val) => {
              setAckFilter(val as 'ALL' | 'OPEN' | 'ACKNOWLEDGED');
              setPage(0);
            },
            minWidth: 190,
            options: [
              { value: 'ALL', label: 'All tasks' },
              { value: 'OPEN', label: 'Open (unacknowledged)' },
              { value: 'ACKNOWLEDGED', label: 'Acknowledged' },
            ],
          },
        ]}
      />

      <OwConfirmDialog
        open={Boolean(ackTarget)}
        onClose={() => setAckTarget(null)}
        onConfirm={async (note) => {
          await ackMutation.mutateAsync(note);
        }}
        title={t('rsAcknowledgeEscalation')}
        description={
          ackTarget
            ? `Acknowledge escalation task ${ackTarget.taskId} for ${ackTarget.clientReference} (${ackTarget.applicantName}).`
            : ''
        }
        confirmLabel={t('confirm')}
        cancelLabel={t('cancel')}
        requireReason={false}
        reasonLabel="Escalation follow-up note (optional)"
        revisionLabel={ackTarget ? `Expected revision: ${ackTarget.revision}` : undefined}
        loading={ackMutation.isPending}
      />
    </Box>
  );
};
