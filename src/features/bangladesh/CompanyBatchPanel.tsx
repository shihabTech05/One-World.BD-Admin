import React, { useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import ApartmentRoundedIcon from '@mui/icons-material/ApartmentRounded';
import ChevronLeftRoundedIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import PeopleOutlineRoundedIcon from '@mui/icons-material/PeopleOutlineRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import { OwButton } from '../../design-system/components/OwButton';
import { OW09_COLORS, OW09_RADIUS } from '../../design-system/tokens/ow09Tokens';
import { useLocalization } from '../../localization/LocalizationContext';
import {
  COMPACT_SWITCHER_THRESHOLD,
  ROSTER_PAGE_SIZE,
  filterAndPaginateApplicantSlots,
  getAdjacentSlotId,
  summarizeApplicantSlot,
  type ApplicantSlotSummary,
  type BatchFilterKind,
  type CompanyApplicantSlot,
} from './companyBatchState';

function statusTextColor(kind: ApplicantSlotSummary['statusKind']): string {
  switch (kind) {
    case 'PAID':
      return '#15803D';
    case 'AWAITING_PAYMENT':
      return OW09_COLORS.primary;
    case 'READY_TO_FINALIZE':
      return '#0F766E';
    default:
      return '#B45309';
  }
}

export interface CompanyApplicantBarProps {
  companyName?: string | null;
  companyLicense?: string | null;
  slots: readonly CompanyApplicantSlot[];
  activeSlotId: string;
  onSelectSlot: (slotId: string) => void;
  onAddSlot: () => void;
  onRemoveSlot: (slotId: string) => void;
  onChangeCompany?: () => void;
  showChangeCompany?: boolean;
  disabled?: boolean;
}

/**
 * Single full-width toolbar for multi-applicant Company intake.
 * - Pinned "+ Add applicant" action stays FIRST on the left regardless of count.
 * - Up to COMPACT_SWITCHER_THRESHOLD (6) applicants: shows clean inline tabs beside it.
 * - Beyond 6 (including 100–200+ applicants): switches to a compact Prev/Next position
 *   pager plus a searchable, paginated roster drawer so performance and layout stay crisp.
 */
export const CompanyApplicantBar: React.FC<CompanyApplicantBarProps> = ({
  companyName,
  companyLicense,
  slots,
  activeSlotId,
  onSelectSlot,
  onAddSlot,
  onRemoveSlot,
  onChangeCompany,
  showChangeCompany = false,
  disabled = false,
}) => {
  const { t, formatNumber } = useLocalization();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const summaries = useMemo(
    () => slots.map((slot, idx) => summarizeApplicantSlot(slot, idx, slots.length)),
    [slots],
  );

  const activeIndex = Math.max(
    0,
    summaries.findIndex((s) => s.slotId === activeSlotId),
  );
  const activeSummary = summaries[activeIndex] ?? summaries[0];
  const prevSlotId = getAdjacentSlotId(slots, activeSlotId, 'prev');
  const nextSlotId = getAdjacentSlotId(slots, activeSlotId, 'next');
  const useCompactPager = slots.length > COMPACT_SWITCHER_THRESHOLD;

  const activeDisplayName = activeSummary?.hasTypedName
    ? activeSummary.displayName
    : t('batchApplicantLabel', { num: formatNumber(activeIndex + 1) });

  return (
    <>
      <Box
        data-testid="company-intake-context-bar"
        sx={{
          backgroundColor: OW09_COLORS.surface,
          border: `1px solid ${OW09_COLORS.border}`,
          borderRadius: `${OW09_RADIUS.control}px`,
          px: { xs: 2, sm: 2.5 },
          py: 2,
          display: 'flex',
          flexDirection: 'column',
          gap: 1.5,
        }}
      >
        {/* Top quiet context line */}
        {(companyName || showChangeCompany) && (
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1.5,
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
              <ApartmentRoundedIcon
                sx={{ fontSize: 17, color: OW09_COLORS.primary, flexShrink: 0 }}
              />
              <Typography
                variant="body2"
                sx={{
                  fontWeight: 600,
                  color: OW09_COLORS.mainText,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {companyName}
              </Typography>
              {companyLicense && (
                <Typography
                  variant="caption"
                  className="tabular-nums"
                  sx={{
                    color: OW09_COLORS.secondaryText,
                    whiteSpace: 'nowrap',
                    display: { xs: 'none', sm: 'inline' },
                  }}
                >
                  · {companyLicense}
                </Typography>
              )}
            </Box>

            {showChangeCompany && onChangeCompany && (
              <OwButton
                intent="text"
                size="small"
                onClick={onChangeCompany}
                sx={{ whiteSpace: 'nowrap', flexShrink: 0, px: 1, minHeight: 32 }}
              >
                {t('companyContextChangeAction')}
              </OwButton>
            )}
          </Box>
        )}

        {/* Primary action row: "+ Add applicant" is ALWAYS pinned FIRST */}
        <Box
          data-testid="company-applicant-switcher"
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            flexWrap: { xs: 'wrap', sm: 'nowrap' },
            minWidth: 0,
          }}
        >
          <OwButton
            intent="primary"
            size="small"
            startIcon={<AddRoundedIcon />}
            disabled={disabled}
            data-testid="company-add-applicant-tab"
            onClick={onAddSlot}
            sx={{
              flexShrink: 0,
              whiteSpace: 'nowrap',
              minHeight: 40,
              px: { xs: 1.5, sm: 2.25 },
              maxWidth: '100%',
            }}
          >
            {t('batchAddApplicant')}
          </OwButton>

          <Divider
            orientation="vertical"
            flexItem
            sx={{
              borderColor: OW09_COLORS.borderSubtle,
              display: { xs: 'none', sm: 'block' },
              my: 0.5,
            }}
          />

          {/* Adaptive middle switcher: inline tabs for small batches (<=6), pager for 7..200+ */}
          {!useCompactPager ? (
            <Box
              role="tablist"
              aria-label={t('batchSwitchHeading')}
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.75,
                flex: { xs: '1 1 100%', sm: 1 },
                minWidth: 0,
                overflowX: 'auto',
                scrollbarWidth: 'thin',
                order: { xs: 3, sm: 2 },
                pt: { xs: 0.5, sm: 0 },
              }}
            >
              {summaries.map((summary, idx) => {
                const isActive = summary.slotId === activeSlotId;
                const shortLabel = summary.hasTypedName
                  ? summary.displayName.split(/\s+/)[0]
                  : t('batchApplicantLabel', { num: formatNumber(idx + 1) });

                return (
                  <Box
                    key={summary.slotId}
                    component="button"
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    data-testid={`company-applicant-tab-${idx + 1}`}
                    disabled={disabled}
                    onClick={() => onSelectSlot(summary.slotId)}
                    sx={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 0.75,
                      px: { xs: 1.5, sm: 1.75 },
                      minHeight: 38,
                      borderRadius: `${OW09_RADIUS.control}px`,
                      border: `1px solid ${isActive ? OW09_COLORS.primary : OW09_COLORS.border}`,
                      backgroundColor: isActive ? '#EDF6F5' : OW09_COLORS.surface,
                      color: isActive ? OW09_COLORS.primary : OW09_COLORS.mainText,
                      fontFamily: 'inherit',
                      fontSize: '0.84375rem',
                      fontWeight: isActive ? 700 : 500,
                      lineHeight: 1.2,
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                      cursor: disabled ? 'not-allowed' : 'pointer',
                      transition: 'background-color 140ms ease, border-color 140ms ease, color 140ms ease',
                      '&:hover': disabled
                        ? undefined
                        : {
                            backgroundColor: isActive ? '#E2F1EF' : OW09_COLORS.surfaceSubtle,
                            borderColor: OW09_COLORS.primary,
                          },
                      '&:focus-visible': {
                        outline: `2px solid ${OW09_COLORS.primary}`,
                        outlineOffset: 2,
                      },
                    }}
                  >
                    <Typography
                      component="span"
                      className="tabular-nums"
                      sx={{
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        color: isActive ? OW09_COLORS.primary : OW09_COLORS.secondaryText,
                      }}
                    >
                      {formatNumber(idx + 1)}
                    </Typography>
                    <span>
                      {summary.hasTypedName ? shortLabel : t('batchApplicantShortWord')}
                    </span>
                  </Box>
                );
              })}
            </Box>
          ) : (
            <Box
              data-testid="company-applicant-pager"
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.75,
                flex: { xs: '1 1 100%', sm: 1 },
                minWidth: 0,
                order: { xs: 3, sm: 2 },
                pt: { xs: 0.5, sm: 0 },
              }}
            >
              <IconButton
                size="small"
                aria-label={t('batchPrevApplicant')}
                data-testid="company-prev-applicant"
                disabled={disabled || !prevSlotId}
                onClick={() => prevSlotId && onSelectSlot(prevSlotId)}
                sx={{
                  border: `1px solid ${OW09_COLORS.border}`,
                  borderRadius: `${OW09_RADIUS.control}px`,
                  width: 36,
                  height: 36,
                  flexShrink: 0,
                }}
              >
                <ChevronLeftRoundedIcon fontSize="small" />
              </IconButton>

              <Box
                component="button"
                type="button"
                onClick={() => setDrawerOpen(true)}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1,
                  px: 1.5,
                  minHeight: 36,
                  minWidth: 0,
                  flex: { xs: 1, sm: '0 1 auto' },
                  maxWidth: 360,
                  border: `1px solid ${OW09_COLORS.border}`,
                  borderRadius: `${OW09_RADIUS.control}px`,
                  backgroundColor: OW09_COLORS.surfaceSubtle,
                  fontFamily: 'inherit',
                  textAlign: 'left',
                  cursor: 'pointer',
                  transition: 'border-color 140ms ease',
                  '&:hover': { borderColor: OW09_COLORS.primary },
                  '&:focus-visible': {
                    outline: `2px solid ${OW09_COLORS.primary}`,
                    outlineOffset: 2,
                  },
                }}
              >
                <Typography
                  variant="body2"
                  className="tabular-nums"
                  sx={{ fontWeight: 700, color: OW09_COLORS.primary, whiteSpace: 'nowrap', flexShrink: 0 }}
                >
                  {formatNumber(activeIndex + 1)} / {formatNumber(slots.length)}
                </Typography>
                <Typography
                  variant="body2"
                  sx={{
                    color: OW09_COLORS.mainText,
                    fontWeight: 500,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {activeDisplayName}
                </Typography>
              </Box>

              <IconButton
                size="small"
                aria-label={t('batchNextApplicant')}
                data-testid="company-next-applicant"
                disabled={disabled || !nextSlotId}
                onClick={() => nextSlotId && onSelectSlot(nextSlotId)}
                sx={{
                  border: `1px solid ${OW09_COLORS.border}`,
                  borderRadius: `${OW09_RADIUS.control}px`,
                  width: 36,
                  height: 36,
                  flexShrink: 0,
                }}
              >
                <ChevronRightRoundedIcon fontSize="small" />
              </IconButton>
            </Box>
          )}

          {/* Right action: searchable & paginated roster drawer for 1..200+ applicants */}
          <OwButton
            intent="secondary"
            size="small"
            startIcon={<PeopleOutlineRoundedIcon />}
            data-testid="company-open-roster-btn"
            onClick={() => setDrawerOpen(true)}
            sx={{
              flexShrink: 0,
              whiteSpace: 'nowrap',
              minHeight: 40,
              px: { xs: 1.25, sm: 2 },
              ml: { xs: 'auto', sm: 0 },
              order: { xs: 2, sm: 3 },
            }}
          >
            {t('batchViewAllCount', { count: formatNumber(slots.length) })}
          </OwButton>
        </Box>
      </Box>

      <ApplicantRosterDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        companyName={companyName}
        summaries={summaries}
        activeSlotId={activeSlotId}
        onSelectSlot={(slotId) => {
          onSelectSlot(slotId);
          setDrawerOpen(false);
        }}
        onAddSlot={onAddSlot}
        onRemoveSlot={onRemoveSlot}
      />
    </>
  );
};

interface ApplicantRosterDrawerProps {
  open: boolean;
  onClose: () => void;
  companyName?: string | null;
  summaries: readonly ApplicantSlotSummary[];
  activeSlotId: string;
  onSelectSlot: (slotId: string) => void;
  onAddSlot: () => void;
  onRemoveSlot: (slotId: string) => void;
}

const ApplicantRosterDrawer: React.FC<ApplicantRosterDrawerProps> = ({
  open,
  onClose,
  companyName,
  summaries,
  activeSlotId,
  onSelectSlot,
  onAddSlot,
  onRemoveSlot,
}) => {
  const { t, formatNumber } = useLocalization();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<BatchFilterKind>('ALL');
  const [page, setPage] = useState(0);

  const paginated = useMemo(
    () =>
      filterAndPaginateApplicantSlots(summaries, {
        search,
        filter,
        page,
        pageSize: ROSTER_PAGE_SIZE,
      }),
    [summaries, search, filter, page],
  );

  const filterOptions: Array<{ key: BatchFilterKind; label: string }> = [
    { key: 'ALL', label: t('batchFilterAll') },
    { key: 'INCOMPLETE', label: t('batchFilterIncomplete') },
    { key: 'READY', label: t('batchFilterReady') },
    { key: 'AWAITING_PAYMENT', label: t('batchFilterUnpaid') },
    { key: 'PAID', label: t('batchFilterPaid') },
  ];

  const getStatusLabel = (summary: ApplicantSlotSummary) => {
    switch (summary.statusKind) {
      case 'PAID':
        return t('batchPaidStatus');
      case 'AWAITING_PAYMENT':
        return t('batchAwaitingPayment');
      case 'READY_TO_FINALIZE':
        return t('batchReadyToFinalize');
      case 'NEEDS_DOCS':
        return t('batchNeedsDocs', { count: formatNumber(summary.missingRequiredDocs) });
      case 'NEEDS_DETAILS':
      default:
        return t('batchNeedsDetails');
    }
  };

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      slotProps={{
        paper: {
          'data-testid': 'company-roster-drawer',
          sx: {
            width: { xs: '100%', sm: 460 },
            maxWidth: '100vw',
            display: 'flex',
            flexDirection: 'column',
            backgroundColor: OW09_COLORS.surface,
          },
        } as React.ComponentProps<typeof Drawer>['slotProps'] extends { paper?: infer P } ? P : never,
      }}
    >
      {/* Header */}
      <Box
        sx={{
          px: 3,
          py: 2.5,
          borderBottom: `1px solid ${OW09_COLORS.borderSubtle}`,
          display: 'flex',
          flexDirection: 'column',
          gap: 1.5,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 1 }}>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="h6" sx={{ fontWeight: 700, color: OW09_COLORS.mainText, lineHeight: 1.25 }}>
              {t('batchRosterTitle')}
            </Typography>
            <Typography
              variant="caption"
              className="tabular-nums"
              sx={{ color: OW09_COLORS.secondaryText, display: 'block', mt: 0.25 }}
            >
              {companyName ? `${companyName} · ` : ''}
              {t('batchApplicantsCount', { count: formatNumber(summaries.length) })} ·{' '}
              {t('batchPaidCount', { count: formatNumber(paginated.counts.PAID) })}
            </Typography>
          </Box>
          <IconButton aria-label={t('close')} onClick={onClose} size="small">
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </Box>

        <Box sx={{ display: 'flex', gap: 1.25, alignItems: 'center' }}>
          <TextField
            size="small"
            fullWidth
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
            placeholder={t('batchSearchPlaceholder')}
            slotProps={{
              htmlInput: { 'data-testid': 'company-roster-search' },
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchRoundedIcon fontSize="small" sx={{ color: OW09_COLORS.secondaryText }} />
                  </InputAdornment>
                ),
                endAdornment: search ? (
                  <InputAdornment position="end">
                    <IconButton
                      size="small"
                      aria-label={t('batchClearSearch')}
                      onClick={() => {
                        setSearch('');
                        setPage(0);
                      }}
                    >
                      <CloseRoundedIcon sx={{ fontSize: 16 }} />
                    </IconButton>
                  </InputAdornment>
                ) : undefined,
              },
            }}
          />
          <OwButton
            intent="primary"
            size="small"
            startIcon={<AddRoundedIcon />}
            data-testid="company-roster-add-applicant"
            onClick={() => {
              onAddSlot();
              onClose();
            }}
            sx={{ whiteSpace: 'nowrap', flexShrink: 0, minHeight: 40 }}
          >
            {t('batchAddShort')}
          </OwButton>
        </Box>

        {/* Functional status filter segmented strip */}
        <Box
          sx={{
            display: 'flex',
            gap: 0.5,
            overflowX: 'auto',
            pb: 0.25,
            scrollbarWidth: 'thin',
          }}
        >
          {filterOptions.map((opt) => {
            const isSelected = filter === opt.key;
            const count = paginated.counts[opt.key];
            return (
              <Box
                key={opt.key}
                component="button"
                type="button"
                onClick={() => {
                  setFilter(opt.key);
                  setPage(0);
                }}
                sx={{
                  px: 1.25,
                  py: 0.65,
                  borderRadius: `${OW09_RADIUS.control}px`,
                  border: `1px solid ${isSelected ? OW09_COLORS.primary : 'transparent'}`,
                  backgroundColor: isSelected ? '#EDF6F5' : OW09_COLORS.surfaceSubtle,
                  color: isSelected ? OW09_COLORS.primary : OW09_COLORS.secondaryText,
                  fontFamily: 'inherit',
                  fontSize: '0.75rem',
                  fontWeight: isSelected ? 700 : 500,
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                  cursor: 'pointer',
                  '&:hover': {
                    color: OW09_COLORS.primary,
                    backgroundColor: '#EDF6F5',
                  },
                }}
              >
                {opt.label}{' '}
                <Box component="span" className="tabular-nums" sx={{ opacity: 0.85 }}>
                  ({formatNumber(count)})
                </Box>
              </Box>
            );
          })}
        </Box>
      </Box>

      {/* Scrollable paginated roster list */}
      <Box sx={{ flex: 1, overflowY: 'auto' }}>
        {paginated.items.length === 0 ? (
          <Box sx={{ p: 4, textAlign: 'center' }}>
            <Typography variant="body2" sx={{ color: OW09_COLORS.secondaryText }}>
              {t('batchNoMatchingApplicants')}
            </Typography>
          </Box>
        ) : (
          paginated.items.map((summary) => {
            const isActive = summary.slotId === activeSlotId;
            const title = summary.hasTypedName
              ? summary.displayName
              : t('batchApplicantLabel', { num: formatNumber(summary.index + 1) });

            return (
              <Box
                key={summary.slotId}
                data-testid={`roster-row-${summary.index + 1}`}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1.5,
                  px: 3,
                  py: 1.75,
                  borderBottom: `1px solid ${OW09_COLORS.borderSubtle}`,
                  backgroundColor: isActive ? '#EDF6F5' : OW09_COLORS.surface,
                  transition: 'background-color 120ms ease',
                  '&:hover': {
                    backgroundColor: isActive ? '#E4F2F0' : OW09_COLORS.surfaceSubtle,
                  },
                }}
              >
                <Box
                  component="button"
                  type="button"
                  onClick={() => onSelectSlot(summary.slotId)}
                  sx={{
                    flex: 1,
                    minWidth: 0,
                    background: 'transparent',
                    border: 'none',
                    p: 0,
                    textAlign: 'left',
                    fontFamily: 'inherit',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 1.5,
                    '&:focus-visible': {
                      outline: `2px solid ${OW09_COLORS.primary}`,
                      outlineOffset: 4,
                    },
                  }}
                >
                  <Typography
                    variant="caption"
                    className="tabular-nums"
                    sx={{
                      width: 34,
                      flexShrink: 0,
                      pt: 0.25,
                      fontWeight: 700,
                      color: isActive ? OW09_COLORS.primary : OW09_COLORS.secondaryText,
                    }}
                  >
                    #{formatNumber(summary.index + 1)}
                  </Typography>
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography
                      variant="body2"
                      sx={{
                        fontWeight: isActive ? 700 : 600,
                        color: OW09_COLORS.mainText,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {title}
                    </Typography>
                    <Typography
                      variant="caption"
                      className="tabular-nums"
                      sx={{ color: OW09_COLORS.secondaryText, display: 'block', mt: 0.15 }}
                    >
                      {summary.identifierText || t('batchNotSavedYet')} ·{' '}
                      {formatNumber(summary.requiredAttached)}/{formatNumber(summary.requiredTotal)}{' '}
                      {t('docsStepShort').toLowerCase()}
                    </Typography>
                    <Typography
                      variant="caption"
                      sx={{
                        color: statusTextColor(summary.statusKind),
                        fontWeight: 600,
                        display: 'block',
                        mt: 0.2,
                      }}
                    >
                      {getStatusLabel(summary)}
                    </Typography>
                  </Box>
                </Box>

                {summary.canRemove && (
                  <IconButton
                    size="small"
                    aria-label={`${t('batchRemoveApplicant')} ${title}`}
                    data-testid={`roster-remove-${summary.index + 1}`}
                    onClick={() => onRemoveSlot(summary.slotId)}
                    sx={{ color: OW09_COLORS.danger, flexShrink: 0 }}
                  >
                    <DeleteOutlineRoundedIcon fontSize="small" />
                  </IconButton>
                )}
              </Box>
            );
          })
        )}
      </Box>

      {/* Pagination Footer */}
      <Box
        sx={{
          px: 3,
          py: 1.75,
          borderTop: `1px solid ${OW09_COLORS.borderSubtle}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1.5,
          backgroundColor: OW09_COLORS.surfaceSubtle,
        }}
      >
        <Typography
          variant="caption"
          className="tabular-nums"
          sx={{ color: OW09_COLORS.secondaryText, fontWeight: 600 }}
        >
          {t('batchShowingRange', {
            start: formatNumber(paginated.startIndex),
            end: formatNumber(paginated.endIndex),
            total: formatNumber(paginated.filteredTotal),
          })}
        </Typography>

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
          <IconButton
            size="small"
            aria-label={t('batchPrevPage')}
            disabled={paginated.page <= 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            sx={{ border: `1px solid ${OW09_COLORS.border}`, width: 32, height: 32 }}
          >
            <ChevronLeftRoundedIcon fontSize="small" />
          </IconButton>
          <Typography
            variant="caption"
            className="tabular-nums"
            sx={{ fontWeight: 700, minWidth: 44, textAlign: 'center' }}
          >
            {formatNumber(paginated.page + 1)} / {formatNumber(paginated.totalPages)}
          </Typography>
          <IconButton
            size="small"
            aria-label={t('batchNextPage')}
            disabled={paginated.page + 1 >= paginated.totalPages}
            onClick={() => setPage((p) => Math.min(paginated.totalPages - 1, p + 1))}
            sx={{ border: `1px solid ${OW09_COLORS.border}`, width: 32, height: 32 }}
          >
            <ChevronRightRoundedIcon fontSize="small" />
          </IconButton>
        </Box>
      </Box>
    </Drawer>
  );
};
