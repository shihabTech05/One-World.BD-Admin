import React, { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminApi } from '../../api/endpoints/adminApi';
import type {
  CompanyRepresentativeRecord,
  StaffAccountRecord,
} from '../../api/contracts/types';
import { OwButton } from '../../design-system/components/OwButton';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwStatusChip, type OwStatusTone } from '../../design-system/components/OwStatusChip';
import { useNotification } from '../../shared/feedback/NotificationContext';
import { OwTextField } from '../../shared/forms/OwTextField';
import { OwConfirmDialog } from '../../shared/overlays/OwConfirmDialog';
import { OwDialog } from '../../shared/overlays/OwDialog';
import { OwDataTable, type OwTableColumn } from '../../shared/tables/OwDataTable';
import { useLocalization } from '../../localization/LocalizationContext';
import { formatStatusLabel } from '../../utilities/formatters';
import { useAuth } from '../authentication/AuthContext';
import { isSelfEscalationAttempt } from '../authentication/permissions';

function getStaffTone(status: StaffAccountRecord['status']): OwStatusTone {
  if (status === 'ACTIVE') return 'success';
  if (status === 'REVOKED') return 'danger';
  return 'warning';
}

/**
 * SC42 — Staff Administration (FM26 / A58) and Company Representative Recovery (OW13-A10).
 * No mandatory device/IP management per FINAL R3. No self-escalation permitted.
 */
export const StaffAccessPage: React.FC = () => {
  const { t, locale, formatDateTime } = useLocalization();
  const { session } = useAuth();
  const { notify } = useNotification();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [pendingStaffAction, setPendingStaffAction] = useState<{
    staff: StaffAccountRecord;
    nextStatus: StaffAccountRecord['status'];
  } | null>(null);

  const [recoveryTarget, setRecoveryTarget] = useState<CompanyRepresentativeRecord | null>(null);
  const [newRepName, setNewRepName] = useState('');
  const [newRepEmail, setNewRepEmail] = useState('');
  const [authorityRef, setAuthorityRef] = useState('');
  const [recoveryReason, setRecoveryReason] = useState('');
  const [recoveryError, setRecoveryError] = useState<string | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-staff-access'],
    queryFn: () => adminApi.getStaffAndCompanyAccess(),
  });

  const staffRows = useMemo(() => {
    const list = data?.data?.staff ?? [];
    if (!search.trim()) return list;
    const q = search.trim().toLowerCase();
    return list.filter(
      (s) =>
        s.fullName.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.role.toLowerCase().includes(q),
    );
  }, [data, search]);

  const companyReps = data?.data?.companyReps ?? [];

  const staffMutation = useMutation({
    mutationFn: (reason: string) => {
      if (!pendingStaffAction || !session) throw new Error('Missing action context');
      return adminApi.updateStaffAccess({
        staffId: pendingStaffAction.staff.staffId,
        nextStatus: pendingStaffAction.nextStatus,
        expectedRevision: pendingStaffAction.staff.revision,
        reason,
        actor: session,
      });
    },
    onSuccess: () => {
      setPendingStaffAction(null);
      queryClient.invalidateQueries({ queryKey: ['admin-staff-access'] });
      notify('Staff access lifecycle updated (A58 / FM26).', 'success');
    },
    onError: (err) => notify(err instanceof Error ? err.message : 'Update failed.', 'error'),
  });

  const recoveryMutation = useMutation({
    mutationFn: () => {
      if (!recoveryTarget || !session) throw new Error('Missing recovery context');
      return adminApi.recoverCompanyRepresentative({
        membershipId: recoveryTarget.membershipId,
        newRepresentativeName: newRepName,
        newRepresentativeEmail: newRepEmail,
        authorityEvidenceRef: authorityRef,
        reason: recoveryReason,
        expectedRevision: recoveryTarget.revision,
        actor: session,
      });
    },
    onSuccess: () => {
      setRecoveryTarget(null);
      setNewRepName('');
      setNewRepEmail('');
      setAuthorityRef('');
      setRecoveryReason('');
      setRecoveryError(null);
      queryClient.invalidateQueries({ queryKey: ['admin-staff-access'] });
      notify('Authorized company representative recovery committed (OW13-A10).', 'success');
    },
    onError: (err) => {
      setRecoveryError(err instanceof Error ? err.message : 'Recovery failed.');
    },
  });

  const staffColumns = useMemo<OwTableColumn<StaffAccountRecord>[]>(
    () => [
      {
        id: 'staff',
        label: 'Staff identity',
        minWidth: 200,
        render: (row) => (
          <Box>
            <Typography variant="subtitle1">{row.fullName}</Typography>
            <Typography variant="body2">{row.email}</Typography>
          </Box>
        ),
      },
      {
        id: 'role',
        label: 'Office & role',
        minWidth: 160,
        render: (row) => (
          <Typography variant="body1">
            {row.office} · {row.role}
          </Typography>
        ),
      },
      {
        id: 'status',
        label: 'Lifecycle status',
        minWidth: 140,
        render: (row) => (
          <OwStatusChip
            label={formatStatusLabel(row.status, locale)}
            tone={getStaffTone(row.status)}
            size="compact"
          />
        ),
      },
      {
        id: 'reason',
        label: 'Last audit reason',
        minWidth: 240,
        hideOnMobile: true,
        render: (row) => <Typography variant="body2">{row.lastActionReason}</Typography>,
      },
      {
        id: 'actions',
        label: t('bdColAction'),
        align: 'right',
        minWidth: 170,
        render: (row) => {
          const isSelf = session ? isSelfEscalationAttempt(session.staffId, row.staffId) : false;
          if (isSelf) {
            return <Typography variant="body2">Active actor (self-edit blocked)</Typography>;
          }
          return row.status === 'ACTIVE' ? (
            <OwButton
              intent="danger"
              onClick={() => setPendingStaffAction({ staff: row, nextStatus: 'REVOKED' })}
            >
              Revoke access
            </OwButton>
          ) : (
            <OwButton
              intent="primary"
              onClick={() => setPendingStaffAction({ staff: row, nextStatus: 'ACTIVE' })}
            >
              Grant active
            </OwButton>
          );
        },
      },
    ],
    [locale, session, t],
  );

  const companyColumns = useMemo<OwTableColumn<CompanyRepresentativeRecord>[]>(
    () => [
      {
        id: 'company',
        label: 'Enrolled company',
        minWidth: 220,
        render: (row) => (
          <Box>
            <Typography variant="subtitle1">{row.companyName}</Typography>
            <Typography variant="body2" className="tabular-nums">
              {row.registrationCode} · Rev {row.revision}
            </Typography>
          </Box>
        ),
      },
      {
        id: 'rep',
        label: 'Single active representative',
        minWidth: 220,
        render: (row) => (
          <Box>
            <Typography variant="body1">{row.activeRepresentativeName}</Typography>
            <Typography variant="body2">{row.activeRepresentativeEmail}</Typography>
          </Box>
        ),
      },
      {
        id: 'updated',
        label: 'Updated',
        minWidth: 160,
        hideOnMobile: true,
        render: (row) => (
          <Typography variant="body2" className="tabular-nums">
            {formatDateTime(row.updatedAt, 'Asia/Dhaka')}
          </Typography>
        ),
      },
      {
        id: 'recover',
        label: 'Recovery (OW13-A10)',
        align: 'right',
        minWidth: 160,
        render: (row) => (
          <OwButton
            intent="secondary"
            onClick={() => {
              setRecoveryTarget(row);
              setNewRepName(row.activeRepresentativeName);
              setNewRepEmail(row.activeRepresentativeEmail);
              setAuthorityRef('');
              setRecoveryReason('');
              setRecoveryError(null);
            }}
          >
            Recover representative
          </OwButton>
        ),
      },
    ],
    [formatDateTime],
  );

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <OwPageHeader
        title={t('adminStaffTitle')}
        subtitle={t('adminStaffSubtitle')}
        breadcrumbs={[
          { label: t('workspaceAdministration'), to: '/administration' },
          { label: t('navAdminStaff') },
        ]}
      />

      <Box>
        <Typography variant="h2" sx={{ mb: 3 }}>
          Staff accounts and office roles (SC42 / FM26 / A58)
        </Typography>
        <OwDataTable
          data-testid="staff-access-table"
          rows={staffRows}
          columns={staffColumns}
          getRowId={(r) => r.staffId}
          totalCount={staffRows.length}
          page={0}
          rowsPerPage={10}
          onPageChange={() => undefined}
          searchValue={search}
          onSearchChange={setSearch}
          searchLabel={t('searchLabel')}
          searchPlaceholder="Search staff name, email, or role"
          loading={isLoading}
          error={error instanceof Error ? error.message : null}
          onRetry={() => refetch()}
        />
      </Box>

      <Box>
        <Typography variant="h2" sx={{ mb: 2 }}>
          Authorized company representative recovery (OW13-A10)
        </Typography>
        <Alert severity="info" sx={{ mb: 3 }}>
          Preserves one active representative at launch and requires verified authority evidence and mandatory audit reason. Previously revoked citizen delegations are never silently restored.
        </Alert>
        <OwDataTable
          rows={companyReps}
          columns={companyColumns}
          getRowId={(r) => r.membershipId}
          totalCount={companyReps.length}
          page={0}
          rowsPerPage={10}
          onPageChange={() => undefined}
          loading={isLoading}
        />
      </Box>

      <OwConfirmDialog
        open={Boolean(pendingStaffAction)}
        onClose={() => setPendingStaffAction(null)}
        onConfirm={async (reason) => {
          await staffMutation.mutateAsync(reason);
        }}
        title={
          pendingStaffAction?.nextStatus === 'REVOKED'
            ? 'Revoke staff authorization (FM26)'
            : 'Activate staff authorization (FM26)'
        }
        description={
          pendingStaffAction
            ? `Update ${pendingStaffAction.staff.fullName} (${pendingStaffAction.staff.role}) to ${pendingStaffAction.nextStatus}.`
            : ''
        }
        confirmLabel={t('confirm')}
        cancelLabel={t('cancel')}
        intent={pendingStaffAction?.nextStatus === 'REVOKED' ? 'danger' : 'primary'}
        requireReason
        reasonLabel="Mandatory governance reason"
        revisionLabel={
          pendingStaffAction ? `Expected revision: ${pendingStaffAction.staff.revision}` : undefined
        }
        loading={staffMutation.isPending}
      />

      <OwDialog
        open={Boolean(recoveryTarget)}
        onClose={() => setRecoveryTarget(null)}
        title="Recover company representative (OW13-A10)"
        subtitle={
          recoveryTarget
            ? `${recoveryTarget.companyName} · Rev ${recoveryTarget.revision}`
            : undefined
        }
        size="standard"
        actions={
          <>
            <OwButton intent="secondary" onClick={() => setRecoveryTarget(null)}>
              {t('cancel')}
            </OwButton>
            <OwButton
              intent="primary"
              loading={recoveryMutation.isPending}
              onClick={() => recoveryMutation.mutate()}
            >
              Commit recovery
            </OwButton>
          </>
        }
      >
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {recoveryError && <Alert severity="error">{recoveryError}</Alert>}
          <OwTextField
            id="ow13-rep-name"
            label="Recovery subject — representative full name"
            value={newRepName}
            onChange={(e) => setNewRepName(e.target.value)}
            required
          />
          <OwTextField
            id="ow13-rep-email"
            label="Representative verified email"
            type="email"
            value={newRepEmail}
            onChange={(e) => setNewRepEmail(e.target.value)}
            required
          />
          <OwTextField
            id="ow13-authority-ref"
            label="Verified authority evidence reference"
            value={authorityRef}
            onChange={(e) => setAuthorityRef(e.target.value)}
            placeholder="e.g. BOARD-RES-2026-441"
            required
          />
          <OwTextField
            id="ow13-reason"
            label="Mandatory recovery reason"
            value={recoveryReason}
            onChange={(e) => setRecoveryReason(e.target.value)}
            multiline
            minRows={3}
            required
          />
        </Box>
      </OwDialog>
    </Box>
  );
};
