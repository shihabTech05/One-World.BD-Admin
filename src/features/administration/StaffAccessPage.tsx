import React, { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import PersonAddRoundedIcon from '@mui/icons-material/PersonAddRounded';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminApi } from '../../api/endpoints/adminApi';
import { createScopedQueryKey, createScopedQueryPrefix } from '../../api/client/queryKeys';
import type {
  CompanyRepresentativeRecord,
  OfficeCode,
  StaffAccountRecord,
  StaffLifecycleStatus,
  StaffRole,
} from '../../api/contracts/types';
import { OwButton } from '../../design-system/components/OwButton';
import { OwPageHeader } from '../../design-system/components/OwPageHeader';
import { OwStatusChip, type OwStatusTone } from '../../design-system/components/OwStatusChip';
import { OW09_SPACE } from '../../design-system/tokens/ow09Tokens';
import { useNotification } from '../../shared/feedback/NotificationContext';
import { OwSelectField } from '../../shared/forms/OwSelectField';
import { OwTextField } from '../../shared/forms/OwTextField';
import { OwDialog } from '../../shared/overlays/OwDialog';
import { OwDataTable, type OwTableColumn } from '../../shared/tables/OwDataTable';
import { paginateRows } from '../../shared/tables/pagination';
import { useLocalization } from '../../localization/LocalizationContext';
import { resolveLocalizedErrorMessage } from '../../localization/errorMessages';
import { formatStatusLabel } from '../../utilities/formatters';
import { useAuth } from '../authentication/AuthContext';
import { isSelfEscalationAttempt } from '../authentication/permissions';

function getStaffTone(status: StaffAccountRecord['status']): OwStatusTone {
  if (status === 'ACTIVE') return 'success';
  if (status === 'REVOKED') return 'danger';
  return 'warning';
}

const ROLE_OPTIONS_BY_OFFICE: Record<OfficeCode, Array<{ value: StaffRole; label: string }>> = {
  BD: [
    { value: 'BD_INTAKE', label: 'Bangladesh Intake Officer' },
    { value: 'BD_REVIEWER', label: 'Bangladesh Reviewer' },
    { value: 'BD_LEAD', label: 'Bangladesh Office Lead' },
    { value: 'BD_TRANSLATOR', label: 'Bangladesh Translator' },
    { value: 'BD_GOV_RECORDER', label: 'Bangladesh Government Decision Recorder' },
  ],
  RS: [
    { value: 'RS_INTAKE', label: 'Serbia Queue Intake Officer' },
    { value: 'RS_INSPECTOR', label: 'Serbia Field Inspector' },
    { value: 'RS_LEGAL', label: 'Serbia Legal Reviewer' },
    { value: 'RS_DECIDER', label: 'Serbia Decision Officer' },
    { value: 'RS_FINAL', label: 'Serbia Final Checker' },
    { value: 'RS_RELEASER', label: 'Serbia Report Releaser' },
    { value: 'RS_LEAD', label: 'Serbia Office Lead' },
  ],
  GLOBAL: [
    { value: 'SUPER_ADMIN', label: 'Governance Super Admin' },
  ],
};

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
  const [staffPage, setStaffPage] = useState(0);
  const [repsPage, setRepsPage] = useState(0);

  // Create Staff modal (FM26)
  const [createOpen, setCreateOpen] = useState(false);
  const [newEmployeeId, setNewEmployeeId] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newOffice, setNewOffice] = useState<OfficeCode>('BD');
  const [newRole, setNewRole] = useState<StaffRole>('BD_REVIEWER');
  const [newStaffReason, setNewStaffReason] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);

  // Manage Staff modal (FM26 / A58 — status, office, role)
  const [manageTarget, setManageTarget] = useState<StaffAccountRecord | null>(null);
  const [manageOffice, setManageOffice] = useState<OfficeCode>('BD');
  const [manageRole, setManageRole] = useState<StaffRole>('BD_REVIEWER');
  const [manageStatus, setManageStatus] = useState<StaffLifecycleStatus>('ACTIVE');
  const [manageReason, setManageReason] = useState('');
  const [manageError, setManageError] = useState<string | null>(null);

  // Company representative recovery / revocation modal (OW13-A10)
  const [recoveryTarget, setRecoveryTarget] = useState<CompanyRepresentativeRecord | null>(null);
  const [recoveryAction, setRecoveryAction] = useState<'RECOVER' | 'REVOKE'>('RECOVER');
  const [newRepName, setNewRepName] = useState('');
  const [newRepEmail, setNewRepEmail] = useState('');
  const [authorityRef, setAuthorityRef] = useState('');
  const [recoveryReason, setRecoveryReason] = useState('');
  const [recoveryError, setRecoveryError] = useState<string | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: createScopedQueryKey(session, 'administration', 'staff-access'),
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
        s.employeeId.toLowerCase().includes(q) ||
        s.role.toLowerCase().includes(q),
    );
  }, [data, search]);

  const companyReps = data?.data?.companyReps ?? [];
  const pagedStaff = useMemo(() => paginateRows(staffRows, staffPage, 10), [staffRows, staffPage]);
  const pagedCompanyReps = useMemo(
    () => paginateRows(companyReps, repsPage, 10),
    [companyReps, repsPage],
  );

  const createStaffMutation = useMutation({
    mutationFn: () => {
      if (!session) throw new Error('Missing authenticated session.');
      return adminApi.createStaffAccount({
        employeeId: newEmployeeId,
        fullName: newFullName,
        email: newEmail,
        office: newOffice,
        role: newRole,
        reason: newStaffReason,
        actor: session,
      });
    },
    onSuccess: () => {
      setCreateOpen(false);
      setNewEmployeeId('');
      setNewFullName('');
      setNewEmail('');
      setNewStaffReason('');
      setCreateError(null);
      queryClient.invalidateQueries({
        queryKey: createScopedQueryPrefix(session, 'administration', 'staff-access'),
      });
      notify('Staff assignment created in PENDING status.', 'success');
    },
    onError: (err) => setCreateError(resolveLocalizedErrorMessage(err, t)),
  });

  const staffMutation = useMutation({
    mutationFn: () => {
      if (!manageTarget || !session) throw new Error('Missing action context');
      return adminApi.updateStaffAccess({
        staffId: manageTarget.staffId,
        nextStatus: manageStatus,
        nextOffice: manageOffice,
        nextRole: manageRole,
        expectedRevision: manageTarget.revision,
        reason: manageReason,
        actor: session,
      });
    },
    onSuccess: () => {
      setManageTarget(null);
      setManageReason('');
      setManageError(null);
      queryClient.invalidateQueries({
        queryKey: createScopedQueryPrefix(session, 'administration', 'staff-access'),
      });
      notify('Staff office, role, and lifecycle updated.', 'success');
    },
    onError: (err) => setManageError(resolveLocalizedErrorMessage(err, t)),
  });

  const recoveryMutation = useMutation({
    mutationFn: () => {
      if (!recoveryTarget || !session) throw new Error('Missing recovery context');
      return adminApi.recoverCompanyRepresentative({
        membershipId: recoveryTarget.membershipId,
        companyId: recoveryTarget.companyId,
        action: recoveryAction,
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
      queryClient.invalidateQueries({
        queryKey: createScopedQueryPrefix(session, 'administration', 'staff-access'),
      });
      notify(
        recoveryAction === 'REVOKE'
          ? 'Company representative membership revoked.'
          : 'Authorized company representative recovery committed.',
        'success',
      );
    },
    onError: (err) => {
      setRecoveryError(resolveLocalizedErrorMessage(err, t));
    },
  });

  const staffColumns = useMemo<OwTableColumn<StaffAccountRecord>[]>(
    () => [
      {
        id: 'staff',
        label: 'Staff identity',
        minWidth: 220,
        render: (row) => (
          <Box>
            <Typography variant="subtitle1">{row.fullName}</Typography>
            <Typography variant="body2">
              {row.employeeId} · {row.email}
            </Typography>
          </Box>
        ),
      },
      {
        id: 'role',
        label: 'Office & role',
        minWidth: 170,
        render: (row) => (
          <Typography variant="body1">
            {formatStatusLabel(row.office, locale)} · {formatStatusLabel(row.role, locale)}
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
        render: (row) => <Typography variant="body2">{row.lastActionReason ?? 'Not returned by the authoritative register'}</Typography>,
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
          if (!row.allowedActions?.includes('A58')) {
            return <Typography variant="body2">No server action permitted</Typography>;
          }
          return (
            <OwButton
              intent="secondary"
              onClick={() => {
                setManageTarget(row);
                setManageOffice(row.office);
                setManageRole(row.role);
                setManageStatus(row.status);
                setManageReason('');
                setManageError(null);
              }}
            >
              Manage access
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
        id: 'status',
        label: 'Membership',
        minWidth: 120,
        render: (row) => (
          <OwStatusChip
            label={formatStatusLabel(row.status, locale)}
            tone={row.status === 'ACTIVE' ? 'success' : 'danger'}
            size="compact"
          />
        ),
      },
      {
        id: 'updated',
        label: 'Updated',
        minWidth: 160,
        hideOnMobile: true,
        render: (row) => (
          <Typography variant="body2" className="tabular-nums">
            {row.updatedAt ? formatDateTime(row.updatedAt, 'Asia/Dhaka') : '—'}
          </Typography>
        ),
      },
      {
        id: 'recover',
        label: 'Recovery',
        align: 'right',
        minWidth: 180,
        render: (row) => (
          <OwButton
            intent="secondary"
            onClick={() => {
              setRecoveryTarget(row);
              setRecoveryAction('RECOVER');
              setNewRepName(row.activeRepresentativeName);
              setNewRepEmail(row.activeRepresentativeEmail);
              setAuthorityRef('');
              setRecoveryReason('');
              setRecoveryError(null);
            }}
          >
            Recover / Revoke
          </OwButton>
        ),
      },
    ],
    [formatDateTime, locale],
  );

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: OW09_SPACE.sectionGap }}>
      <OwPageHeader
        title={t('adminStaffTitle')}
        subtitle={t('adminStaffSubtitle')}
        breadcrumbs={[
          { label: t('workspaceAdministration'), to: '/administration' },
          { label: t('navAdminStaff') },
        ]}
        actions={
          <OwButton
            intent="primary"
            startIcon={<PersonAddRoundedIcon />}
            onClick={() => {
              setCreateOpen(true);
              setCreateError(null);
            }}
          >
            Add staff assignment
          </OwButton>
        }
        disableBottomMargin
      />

      <OwDataTable
        data-testid="staff-access-table"
        title="Staff accounts"
        countLabel={staffRows.length === 1 ? '1 account' : `${staffRows.length} accounts`}
        rows={pagedStaff.items}
        columns={staffColumns}
        getRowId={(r) => r.staffId}
        totalCount={staffRows.length}
        page={pagedStaff.safePage}
        rowsPerPage={10}
        onPageChange={setStaffPage}
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setStaffPage(0);
        }}
        searchLabel={t('searchLabel')}
        searchPlaceholder="Search ID, name, email, or role"
        loading={isLoading}
        error={error ? resolveLocalizedErrorMessage(error, t) : null}
        onRetry={() => refetch()}
      />

      <Box sx={{ display: 'flex', flexDirection: 'column', gap: OW09_SPACE.controlGap }}>
        <Alert severity="info">
          Preserves one active representative at launch and requires verified authority evidence and mandatory audit reason. Previously revoked citizen delegations are never silently restored.
        </Alert>
        {data?.data?.companyReps === null ? (
          <Alert severity="info">
            The current authoritative API does not expose a global company representative register. No company membership records are inferred or presented here.
          </Alert>
        ) : (
          <OwDataTable
            title="Company representatives"
            countLabel={companyReps.length === 1 ? '1 representative' : `${companyReps.length} representatives`}
            rows={pagedCompanyReps.items}
            columns={companyColumns}
            getRowId={(r) => r.membershipId}
            totalCount={companyReps.length}
            page={pagedCompanyReps.safePage}
            rowsPerPage={10}
            onPageChange={setRepsPage}
            loading={isLoading}
            error={error ? resolveLocalizedErrorMessage(error, t) : null}
            onRetry={() => refetch()}
          />
        )}
      </Box>

      {/* FM26 — Create New Staff Assignment */}
      <OwDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create staff assignment"
        subtitle="New staff assignments start in PENDING lifecycle status and are enforced server-side."
        size="standard"
        actions={
          <>
            <OwButton intent="secondary" onClick={() => setCreateOpen(false)}>
              {t('cancel')}
            </OwButton>
            <OwButton
              intent="primary"
              loading={createStaffMutation.isPending}
              onClick={() => createStaffMutation.mutate()}
            >
              Create staff assignment
            </OwButton>
          </>
        }
      >
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {createError && <Alert severity="error">{createError}</Alert>}
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: '20px' }}>
            <OwTextField
              id="fm26-emp-id"
              label="Employee ID"
              value={newEmployeeId}
              onChange={(e) => setNewEmployeeId(e.target.value)}
              placeholder="e.g. OWBD-BD-019"
              required
            />
            <OwTextField
              id="fm26-full-name"
              label="Staff full name"
              value={newFullName}
              onChange={(e) => setNewFullName(e.target.value)}
              required
            />
          </Box>
          <OwTextField
            id="fm26-email"
            label="Work email"
            type="email"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            required
          />
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: '20px' }}>
            <OwSelectField
              id="fm26-office"
              label="Assigned office"
              value={newOffice}
              onChange={(val) => {
                const next = val as OfficeCode;
                setNewOffice(next);
                setNewRole(ROLE_OPTIONS_BY_OFFICE[next][0].value);
              }}
              options={[
                { value: 'BD', label: 'Bangladesh Office (BD)' },
                { value: 'RS', label: 'Serbia Office (RS)' },
                { value: 'GLOBAL', label: 'Global Administration (GLOBAL)' },
              ]}
            />
            <OwSelectField
              id="fm26-role"
              label="Authorized role"
              value={newRole}
              onChange={(val) => setNewRole(val as StaffRole)}
              options={ROLE_OPTIONS_BY_OFFICE[newOffice].map(({ value }) => ({
                value,
                label: formatStatusLabel(value, locale),
              }))}
            />
          </Box>
          <OwTextField
            id="fm26-create-reason"
            label="Mandatory onboarding authorization reason"
            value={newStaffReason}
            onChange={(e) => setNewStaffReason(e.target.value)}
            multiline
            minRows={3}
            required
          />
        </Box>
      </OwDialog>

      {/* FM26 / A58 — Manage Existing Staff Office, Role & Lifecycle */}
      <OwDialog
        open={Boolean(manageTarget)}
        onClose={() => setManageTarget(null)}
        title="Manage staff authorization"
        subtitle={
          manageTarget
            ? `${manageTarget.fullName} (${manageTarget.employeeId}) · Expected Rev ${manageTarget.revision}`
            : undefined
        }
        size="standard"
        actions={
          <>
            <OwButton intent="secondary" onClick={() => setManageTarget(null)}>
              {t('cancel')}
            </OwButton>
            <OwButton
              intent={manageStatus === 'REVOKED' ? 'danger' : 'primary'}
              loading={staffMutation.isPending}
              onClick={() => staffMutation.mutate()}
            >
              Commit authorization update
            </OwButton>
          </>
        }
      >
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {manageError && <Alert severity="error">{manageError}</Alert>}
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: '20px' }}>
            <OwSelectField
              id="fm26-edit-office"
              label="Assigned office"
              value={manageOffice}
              onChange={(val) => {
                const next = val as OfficeCode;
                setManageOffice(next);
                setManageRole(ROLE_OPTIONS_BY_OFFICE[next][0].value);
              }}
              options={[
                { value: 'BD', label: 'Bangladesh Office (BD)' },
                { value: 'RS', label: 'Serbia Office (RS)' },
                { value: 'GLOBAL', label: 'Global Administration (GLOBAL)' },
              ]}
            />
            <OwSelectField
              id="fm26-edit-role"
              label="Authorized role"
              value={manageRole}
              onChange={(val) => setManageRole(val as StaffRole)}
              options={ROLE_OPTIONS_BY_OFFICE[manageOffice].map(({ value }) => ({
                value,
                label: formatStatusLabel(value, locale),
              }))}
            />
          </Box>
          <OwSelectField
            id="fm26-edit-status"
            label="Lifecycle status"
            value={manageStatus}
            onChange={(val) => setManageStatus(val as StaffLifecycleStatus)}
            options={[
              { value: 'PENDING', label: 'PENDING' },
              { value: 'ACTIVE', label: 'ACTIVE' },
              { value: 'REVOKED', label: 'REVOKED' },
            ]}
          />
          <OwTextField
            id="fm26-edit-reason"
            label="Mandatory governance reason"
            value={manageReason}
            onChange={(e) => setManageReason(e.target.value)}
            multiline
            minRows={3}
            required
          />
        </Box>
      </OwDialog>

      {/* OW13-A10 — Company Representative Recovery / Revocation */}
      <OwDialog
        open={Boolean(recoveryTarget)}
        onClose={() => setRecoveryTarget(null)}
        title="Company representative governance"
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
              intent={recoveryAction === 'REVOKE' ? 'danger' : 'primary'}
              loading={recoveryMutation.isPending}
              onClick={() => recoveryMutation.mutate()}
            >
              {recoveryAction === 'REVOKE' ? 'Commit revocation' : 'Commit recovery'}
            </OwButton>
          </>
        }
      >
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {recoveryError && <Alert severity="error">{recoveryError}</Alert>}
          <OwSelectField
            id="ow13-action"
            label="Governance action"
            value={recoveryAction}
            onChange={(val) => setRecoveryAction(val as 'RECOVER' | 'REVOKE')}
            options={[
              { value: 'RECOVER', label: 'RECOVER — Replace / restore single active representative' },
              { value: 'REVOKE', label: 'REVOKE — Suspend active company representative access' },
            ]}
          />
          {recoveryAction === 'RECOVER' && (
            <>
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
            </>
          )}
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
            label="Mandatory governance reason"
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
