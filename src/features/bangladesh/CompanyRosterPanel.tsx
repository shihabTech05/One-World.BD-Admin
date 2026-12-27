import React, { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import { OwButton } from '../../design-system/components/OwButton';
import { OwStatusChip } from '../../design-system/components/OwStatusChip';
import { OW09_COLORS } from '../../design-system/tokens/ow09Tokens';
import { OwTableFilterBar } from '../../shared/tables/OwTableFilterBar';
import { useLocalization } from '../../localization/LocalizationContext';
import { formatStatusLabel } from '../../utilities/formatters';
import type { BangladeshCompanyRosterItem, PaymentStatus } from '../../api/contracts/types';
import { filterAndPaginateRoster } from './intakePaymentRules';

export interface CompanyRosterPanelProps {
  companyName: string;
  registrationCode?: string;
  recruitingLicenseNumber?: string;
  items: readonly BangladeshCompanyRosterItem[];
  loading?: boolean;
  errorMessage?: string | null;
  onRetry?: () => void;
  onSelectCase: (item: BangladeshCompanyRosterItem) => void;
  onAddApplicant?: () => void;
  addApplicantLabel?: string;
}

function paymentChipTone(status: PaymentStatus): 'success' | 'danger' | 'warning' | 'neutral' {
  switch (status) {
    case 'PAID':
      return 'success';
    case 'FAILED':
      return 'danger';
    case 'PENDING':
      return 'warning';
    default:
      return 'neutral';
  }
}

export const CompanyRosterPanel: React.FC<CompanyRosterPanelProps> = ({
  companyName,
  registrationCode,
  recruitingLicenseNumber,
  items,
  loading = false,
  errorMessage = null,
  onRetry,
  onSelectCase,
  onAddApplicant,
  addApplicantLabel,
}) => {
  const { t, locale, formatDate, formatNumber } = useLocalization();
  const [search, setSearch] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<'ALL' | PaymentStatus>('ALL');
  const [docFilter, setDocFilter] = useState<'ALL' | 'COMPLETE' | 'INCOMPLETE'>('ALL');
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(20);

  const paged = useMemo(
    () =>
      filterAndPaginateRoster(items, {
        search,
        paymentFilter,
        docFilter,
        page,
        pageSize,
      }),
    [items, search, paymentFilter, docFilter, page, pageSize],
  );

  return (
    <Box
      data-testid="company-roster-panel"
      sx={{ display: 'flex', flexDirection: 'column', gap: '20px' }}
    >
      <Divider />
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '14px',
        }}
      >
        <Box>
          <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
            {companyName} — {t('ow14ViewRoster')} ({formatNumber(items.length)})
          </Typography>
          <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText }}>
            {registrationCode ? `Reg: ${registrationCode}` : ''}
            {recruitingLicenseNumber ? ` · RL: ${recruitingLicenseNumber}` : ''}
            {` · ${t('rosterIndependentCaseNote')}`}
          </Typography>
        </Box>
        {onAddApplicant && (
          <OwButton
            data-testid="company-roster-panel-add-btn"
            intent="primary"
            startIcon={<AddRoundedIcon />}
            onClick={onAddApplicant}
          >
            {addApplicantLabel ?? t('rosterAddApplicant')}
          </OwButton>
        )}
      </Box>

      {/* Reusable search & filter bar */}
      <OwTableFilterBar
        variant="inline"
        searchId="roster-applicant-search"
        searchLabel={t('rosterSearchLabel')}
        searchPlaceholder={t('rosterSearchPlaceholder')}
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(0);
        }}
        hasActiveFilters={
          search.trim().length > 0 || paymentFilter !== 'ALL' || docFilter !== 'ALL'
        }
        onResetFilters={() => {
          setSearch('');
          setPaymentFilter('ALL');
          setDocFilter('ALL');
          setPage(0);
        }}
        resetFiltersLabel={t('clearFilters')}
        filters={[
          {
            id: 'roster-payment-filter',
            label: t('bdColPaidStatus'),
            value: paymentFilter,
            minWidth: 145,
            onChange: (val) => {
              setPaymentFilter(val as 'ALL' | PaymentStatus);
              setPage(0);
            },
            options: [
              { value: 'ALL', label: t('bdFilterAllStatuses') },
              { value: 'PAID', label: formatStatusLabel('PAID', locale) },
              { value: 'FAILED', label: formatStatusLabel('FAILED', locale) },
              { value: 'PENDING', label: formatStatusLabel('PENDING', locale) },
              { value: 'UNPAID', label: formatStatusLabel('UNPAID', locale) },
            ],
          },
          {
            id: 'roster-doc-filter',
            label: t('rosterDocStatusLabel'),
            value: docFilter,
            minWidth: 145,
            onChange: (val) => {
              setDocFilter(val as 'ALL' | 'COMPLETE' | 'INCOMPLETE');
              setPage(0);
            },
            options: [
              { value: 'ALL', label: t('rosterDocAll') },
              { value: 'COMPLETE', label: t('rosterDocComplete') },
              { value: 'INCOMPLETE', label: t('rosterDocIncomplete') },
            ],
          },
          {
            id: 'roster-page-size',
            label: t('rowsPerPage'),
            value: String(pageSize),
            defaultValue: '20',
            minWidth: 100,
            onChange: (val) => {
              setPageSize(Number(val));
              setPage(0);
            },
            options: [
              { value: '10', label: formatNumber(10) },
              { value: '20', label: formatNumber(20) },
              { value: '50', label: formatNumber(50) },
            ],
          },
        ]}
      />

      {errorMessage && (
        <Alert
          severity="error"
          action={
            onRetry ? (
              <OwButton intent="text" onClick={onRetry}>
                {t('retry')}
              </OwButton>
            ) : undefined
          }
        >
          {errorMessage}
        </Alert>
      )}

      {loading ? (
        <Typography variant="body2">{t('loadingCompanyApplications')}</Typography>
      ) : paged.total === 0 ? (
        <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText }}>
          {items.length === 0 ? t('noRecords') : t('noMatchingRecords')}
        </Typography>
      ) : (
        <Stack spacing={0} sx={{ borderTop: `1px solid ${OW09_COLORS.borderSubtle}` }}>
          {paged.items.map((item) => (
            <Box
              key={item.caseId}
              data-testid={`roster-row-${item.caseId}`}
              sx={{
                py: 2.25,
                px: 1,
                borderBottom: `1px solid ${OW09_COLORS.borderSubtle}`,
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '14px',
                transition: 'background-color 120ms ease',
                '&:hover': {
                  backgroundColor: OW09_COLORS.surfaceSubtle,
                },
              }}
            >
              <Box sx={{ minWidth: 220, flex: 1 }}>
                <Typography variant="subtitle2" className="tabular-nums" sx={{ fontWeight: 700 }}>
                  {item.reference} · {item.applicantName}
                </Typography>
                <Typography variant="body2" className="tabular-nums" sx={{ color: OW09_COLORS.secondaryText }}>
                  {item.passportNumber}
                  {item.employerDeclaredName ? ` · ${item.employerDeclaredName}` : ''}
                </Typography>
                <Typography variant="body2" sx={{ mt: 0.25 }}>
                  <Box component="span" sx={{ color: OW09_COLORS.secondaryText }}>
                    {t('rosterDocStatusLabel')}:
                  </Box>{' '}
                  {item.documentStatusSummary ?? formatStatusLabel(item.reviewStatus, locale)}
                </Typography>
                {item.nextAction && (
                  <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText }}>
                    <Box component="span" sx={{ color: OW09_COLORS.mainText, fontWeight: 600 }}>
                      {t('rosterNextActionLabel')}:
                    </Box>{' '}
                    {item.nextAction}
                  </Typography>
                )}
                <Typography variant="caption" className="tabular-nums" sx={{ color: OW09_COLORS.secondaryText }}>
                  {item.submittedAtUnknown || !item.submittedAt ? '—' : formatDate(item.submittedAt, 'Asia/Dhaka')}
                </Typography>
              </Box>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.25, alignItems: 'center' }}>
                <OwStatusChip
                  label={item.paymentUnknown ? '—' : formatStatusLabel(item.paidStatus, locale)}
                  tone={item.paymentUnknown ? 'neutral' : paymentChipTone(item.paidStatus)}
                  size="compact"
                />
                <OwStatusChip
                  label={formatStatusLabel(item.reviewStatus, locale)}
                  tone={
                    item.reviewStatus === 'TRANSFERRED' || item.reviewStatus === 'READY_FOR_TRANSFER'
                      ? 'success'
                      : item.reviewStatus === 'DRAFT' || item.reviewStatus === 'AWAITING_PAYMENT'
                        ? 'warning'
                        : 'neutral'
                  }
                  size="compact"
                />
                <OwButton
                  size="small"
                  intent="secondary"
                  sx={{ whiteSpace: 'nowrap' }}
                  onClick={() => onSelectCase(item)}
                >
                  {item.reviewStatus === 'DRAFT' ? t('resumeDraft') : t('viewDetails')}
                </OwButton>
              </Box>
            </Box>
          ))}
        </Stack>
      )}

      {/* Unlimited Pagination Bar */}
      {paged.total > 0 && (
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '14px',
            pt: 1,
          }}
        >
          <Typography variant="body2" className="tabular-nums" sx={{ color: OW09_COLORS.secondaryText }}>
            {t('rosterShowingRange', {
              from: formatNumber(paged.safePage * pageSize + 1),
              to: formatNumber(Math.min(paged.total, (paged.safePage + 1) * pageSize)),
              total: formatNumber(paged.total),
            })}
          </Typography>
          <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center' }}>
            <OwButton
              size="small"
              intent="secondary"
              startIcon={<ArrowBackRoundedIcon />}
              disabled={paged.safePage <= 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              {t('back')}
            </OwButton>
            <Typography variant="body2" className="tabular-nums">
              {formatNumber(paged.safePage + 1)} / {formatNumber(paged.totalPages)}
            </Typography>
            <OwButton
              size="small"
              intent="secondary"
              endIcon={<ArrowForwardRoundedIcon />}
              disabled={paged.safePage >= paged.totalPages - 1}
              onClick={() => setPage((p) => Math.min(paged.totalPages - 1, p + 1))}
            >
              {t('nextPage')}
            </OwButton>
          </Box>
        </Box>
      )}
    </Box>
  );
};
