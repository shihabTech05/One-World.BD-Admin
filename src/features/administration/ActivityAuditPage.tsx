import React, { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import Typography from '@mui/material/Typography';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { adminApi } from '../../api/endpoints/adminApi';
import { createScopedQueryKey } from '../../api/client/queryKeys';
import type { AuditActivityRecord } from '../../api/contracts/types';
import { getAppEnvironment } from '../../app/configuration/env';
import { OwButton } from '../../design-system/components/OwButton';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwStatusChip } from '../../design-system/components/OwStatusChip';
import { OW09_COLORS, OW09_SPACE } from '../../design-system/tokens/ow09Tokens';
import { OwDrawer } from '../../shared/overlays/OwDrawer';
import { OwDataTable, type OwTableColumn } from '../../shared/tables/OwDataTable';
import { paginateRows } from '../../shared/tables/pagination';
import { useLocalization } from '../../localization/LocalizationContext';
import { resolveLocalizedErrorMessage } from '../../localization/errorMessages';
import { formatStatusLabel } from '../../utilities/formatters';
import { useAuth } from '../authentication/AuthContext';

/**
 * SC50 — Activity and Audit Ledger (A60).
 * Strictly read-only, purpose-limited redacted projection with zero audit deletion controls.
 */
export const ActivityAuditPage: React.FC = () => {
  const { t, locale, formatDateTime, formatNumber } = useLocalization();
  const { session } = useAuth();
  const navigate = useNavigate();
  const env = getAppEnvironment();
  const connectedApi = env.dataMode === 'connected';
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('ALL');
  const [purpose, setPurpose] = useState('ALL');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [selectedEvent, setSelectedEvent] = useState<AuditActivityRecord | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: createScopedQueryKey(session, 'administration', 'audit', {
      search,
      category,
      purpose: connectedApi ? 'ADMIN_ACTIVITY_REVIEW' : purpose,
      locale,
    }),
    queryFn: () => adminApi.getAuditActivity({
      search,
      category,
      purpose: connectedApi ? 'ADMIN_ACTIVITY_REVIEW' : purpose,
      locale,
    }),
  });

  const allRows = data?.data ?? [];
  const totalCount = allRows.length;
  const { safePage, items: pagedRows } = useMemo(
    () => paginateRows(allRows, page, rowsPerPage),
    [allRows, page, rowsPerPage],
  );

  const columns = useMemo<OwTableColumn<AuditActivityRecord>[]>(
    () => [
      {
        id: 'timestamp',
        label: 'Timestamp',
        minWidth: 195,
        render: (row) => (
          <Typography variant="body2" className="tabular-nums" sx={{ whiteSpace: 'nowrap' }}>
            {formatDateTime(row.timestamp, 'Asia/Dhaka')}
          </Typography>
        ),
      },
      {
        id: 'category',
        label: 'Category & purpose',
        minWidth: 165,
        render: (row) => (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75, alignItems: { xs: 'flex-end', md: 'flex-start' } }}>
            <OwStatusChip
              label={formatStatusLabel(row.category, locale)}
              tone="neutral"
              size="compact"
            />
            {!connectedApi && row.purposeScope && (
              <Typography variant="body2">{formatStatusLabel(row.purposeScope, locale)}</Typography>
            )}
          </Box>
        ),
      },
      {
        id: 'action',
        label: 'Action & summary',
        minWidth: 300,
        render: (row) => (
          <Box>
            <Typography variant="subtitle1">{row.action}</Typography>
            <Typography variant="body2">{row.summary ?? row.action}</Typography>
          </Box>
        ),
      },
      {
        id: 'target',
        label: 'Target reference',
        minWidth: 185,
        hideOnMobile: true,
        render: (row) => (
          <Typography variant="body1" className="tabular-nums" sx={{ whiteSpace: 'nowrap' }}>
            {row.targetReference}
          </Typography>
        ),
      },
      {
        id: 'actor',
        label: 'Actor & role',
        minWidth: 200,
        hideOnMobile: true,
        render: (row) => (
          <Box>
            <Typography variant="body1">{row.actorName ?? row.actorRef ?? '—'}</Typography>
            <Typography variant="body2">{row.actorRole ? formatStatusLabel(row.actorRole, locale) : '—'}</Typography>
          </Box>
        ),
      },
    ],
    [formatDateTime, locale],
  );

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: OW09_SPACE.sectionGap }}>
      <OwPageHeader
        title={t('adminAuditTitle')}
        subtitle={t('adminAuditSubtitle')}
        breadcrumbs={[
          { label: t('workspaceAdministration'), to: '/administration' },
          { label: t('navAdminAudit') },
        ]}
        disableBottomMargin
      />

      {connectedApi && (
        <Alert severity="info">
          This view is opened for the fixed purpose “Admin activity review.” Event purpose is not exposed by the authorized audit projection.
        </Alert>
      )}

      <OwDataTable
        data-testid="audit-activity-table"
        title="Audit events"
        countLabel={
          locale === 'en' && totalCount === 1
            ? '1 event'
            : `${formatNumber(totalCount)} events`
        }
        rows={pagedRows}
        columns={columns}
        getRowId={(r) => r.activityId}
        totalCount={totalCount}
        page={safePage}
        rowsPerPage={rowsPerPage}
        onPageChange={setPage}
        onRowsPerPageChange={(next) => {
          setRowsPerPage(next);
          setPage(0);
        }}
        onRowClick={(row) => setSelectedEvent(row)}
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(0);
        }}
        searchLabel={t('searchLabel')}
        searchPlaceholder="Search actor, ref, or action"
        loading={isLoading}
        error={error ? resolveLocalizedErrorMessage(error, t) : null}
        onRetry={() => refetch()}
        hasActiveFilters={category !== 'ALL' || (!connectedApi && purpose !== 'ALL')}
        onResetFilters={() => {
          setSearch('');
          setCategory('ALL');
          setPurpose('ALL');
          setPage(0);
        }}
        filters={[
          {
            id: 'audit-category-filter',
            label: 'Activity category',
            value: category,
            onChange: (val) => {
              setCategory(val);
              setPage(0);
            },
            minWidth: 175,
            options: connectedApi
              ? [
                  { value: 'ALL', label: 'All entity types' },
                  { value: 'CASE', label: 'Case' },
                  { value: 'DOCUMENT', label: 'Document' },
                  { value: 'EMPLOYER', label: 'Employer' },
                  { value: 'SITE', label: 'Work site' },
                  { value: 'INSPECTION', label: 'Inspection' },
                  { value: 'DECISION', label: 'Decision' },
                  { value: 'REPORT_RELEASE', label: 'Report release' },
                  { value: 'STAFF_ACCESS', label: 'Staff access' },
                  { value: 'CMS', label: 'Content' },
                  { value: 'FEE_POLICY', label: 'Fee policy' },
                  { value: 'APPROVAL_POLICY', label: 'Approval policy' },
                  { value: 'WORKING_CALENDAR', label: 'Working calendar' },
                  { value: 'REFERENCE_DATASET', label: 'Reference data' },
                ]
              : [
                  { value: 'ALL', label: 'All categories' },
                  { value: 'AUTH', label: 'Authentication' },
                  { value: 'REVIEW', label: 'Evidence review' },
                  { value: 'TRANSFER', label: 'Transfer' },
                  { value: 'INSPECTION', label: 'Inspection' },
                  { value: 'DECISION', label: 'Decision' },
                  { value: 'REPORT', label: 'Report & distribution' },
                  { value: 'GOVERNANCE', label: 'Governance' },
                ],
          },
          ...(!connectedApi
            ? [
                {
                  id: 'audit-purpose-filter',
                  label: 'Purpose scope',
                  value: purpose,
                  onChange: (val: string) => {
                    setPurpose(val);
                    setPage(0);
                  },
                  minWidth: 200,
                  options: [
                    { value: 'ALL', label: 'All purposes' },
                    { value: 'OPERATIONAL_OVERSIGHT', label: 'Operational oversight' },
                    { value: 'CASE_INTAKE', label: 'Assisted intake' },
                    { value: 'CASE_REVIEW', label: 'Case review' },
                    { value: 'CASE_QUALITY_REVIEW', label: 'Case quality review' },
                    { value: 'PAYMENT_SIMULATION', label: 'Payment simulation' },
                    { value: 'EVIDENCE_REQUEST', label: 'Evidence request' },
                    { value: 'HANDOFF_AUDIT', label: 'Transfer & handoff' },
                    { value: 'EMPLOYER_VERIFICATION', label: 'Employer verification' },
                    { value: 'QUEUE_ASSIGNMENT', label: 'Queue assignment' },
                    { value: 'CASE_PROCESSING', label: 'Case processing' },
                    { value: 'SITE_VERSIONING', label: 'Site versioning' },
                    { value: 'FIELD_INSPECTION', label: 'Field inspection' },
                    { value: 'CASE_DECISION', label: 'Case decision' },
                    { value: 'REPORT_RELEASE', label: 'Report release' },
                    { value: 'DELIVERY_MONITORING', label: 'Delivery monitoring' },
                    { value: 'ESCALATION_OVERSIGHT', label: 'Escalation oversight' },
                    { value: 'ACCESS_GOVERNANCE', label: 'Access governance' },
                    { value: 'COMPANY_MEMBERSHIP', label: 'Company membership' },
                    { value: 'LOCKED_CORRECTION', label: 'Locked correction' },
                    { value: 'POLICY_GOVERNANCE', label: 'Policy governance' },
                    { value: 'CALENDAR_GOVERNANCE', label: 'Calendar governance' },
                    { value: 'REFERENCE_DATA', label: 'Reference data' },
                    { value: 'CMS_PUBLISHING', label: 'CMS publishing' },
                  ],
                },
              ]
            : []),
        ]}
      />

      <OwDrawer
        open={Boolean(selectedEvent)}
        onClose={() => setSelectedEvent(null)}
        title="Redacted audit event details"
        subtitle={
          selectedEvent
            ? `${selectedEvent.activityId} · ${formatDateTime(selectedEvent.timestamp, 'Asia/Dhaka')}`
            : undefined
        }
      >
        {selectedEvent && (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: '14px' }}>
              <OwStatusChip label={formatStatusLabel(selectedEvent.category, locale)} tone="neutral" />
              {!connectedApi && selectedEvent.purposeScope && (
                <OwStatusChip label={formatStatusLabel(selectedEvent.purposeScope, locale)} tone="neutral" />
              )}
              {selectedEvent.revisionLabel && (
                <OwStatusChip label={selectedEvent.revisionLabel} tone="neutral" />
              )}
            </Box>
            <Box>
              <Typography variant="subtitle2" sx={{ color: OW09_COLORS.secondaryText }}>
                Action
              </Typography>
              <Typography variant="h3">{selectedEvent.action}</Typography>
            </Box>
            <Box>
              <Typography variant="subtitle2" sx={{ color: OW09_COLORS.secondaryText }}>
                Summary (redacted operational projection)
              </Typography>
              <Typography variant="body1">{selectedEvent.summary ?? selectedEvent.action}</Typography>
            </Box>
            <Divider />
            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
              <Box>
                <Typography variant="subtitle2" sx={{ color: OW09_COLORS.secondaryText }}>
                  Actor
                </Typography>
                <Typography variant="body1">{selectedEvent.actorName ?? selectedEvent.actorRef ?? '—'}</Typography>
                <Typography variant="body2">{selectedEvent.actorRole ? formatStatusLabel(selectedEvent.actorRole, locale) : '—'}</Typography>
              </Box>
              <Box>
                <Typography variant="subtitle2" sx={{ color: OW09_COLORS.secondaryText }}>
                  Target reference
                </Typography>
                <Typography variant="body1" className="tabular-nums">
                  {selectedEvent.targetReference}
                </Typography>
              </Box>
            </Box>
            {selectedEvent.purposeScope === 'LOCKED_CORRECTION' && (
              <Box sx={{ pt: '16px' }}>
                <OwButton
                  intent="secondary"
                  onClick={() => {
                    setSelectedEvent(null);
                    navigate('/administration/corrections');
                  }}
                >
                  Open controlled corrections workspace
                </OwButton>
              </Box>
            )}
          </Box>
        )}
      </OwDrawer>
    </Box>
  );
};
