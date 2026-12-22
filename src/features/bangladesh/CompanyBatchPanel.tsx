import React, { useEffect, useMemo, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Collapse from '@mui/material/Collapse';
import Divider from '@mui/material/Divider';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import ChevronLeftRoundedIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import KeyboardArrowUpRoundedIcon from '@mui/icons-material/KeyboardArrowUpRounded';
import PeopleOutlineRoundedIcon from '@mui/icons-material/PeopleOutlineRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import { OwButton } from '../../design-system/components/OwButton';
import { OW09_COLORS, OW09_LAYOUT, OW09_RADIUS, OW09_SPACE } from '../../design-system/tokens/ow09Tokens';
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
  slots: readonly CompanyApplicantSlot[];
  activeSlotId: string;
  onSelectSlot: (slotId: string) => void;
  onAddSlot: () => void;
  onRemoveSlot: (slotId: string) => void;
  disabled?: boolean;
}

/**
 * Compact horizontal toolbar for multi-applicant Company intake on tablet/mobile (< lg).
 * - Pinned "+ Add applicant" action stays FIRST on the left regardless of count.
 * - Up to COMPACT_SWITCHER_THRESHOLD (6) applicants: inline tabs beside it.
 * - Beyond 6 (100–200+ applicants): Prev/Next position pager + searchable, paginated drawer.
 */
export const CompanyApplicantBar: React.FC<CompanyApplicantBarProps> = ({
  companyName,
  slots,
  activeSlotId,
  onSelectSlot,
  onAddSlot,
  onRemoveSlot,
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
          border: `1px solid ${OW09_COLORS.studioHairline}`,
          borderRadius: `${OW09_RADIUS.card}px`,
          boxShadow: OW09_LAYOUT.cardShadow,
          px: { xs: '14px', sm: '20px' },
          py: '12px',
        }}
      >
        {/* Single-row toolbar: "+ Add applicant" is ALWAYS pinned FIRST */}
        <Box
          data-testid="company-applicant-switcher"
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: OW09_SPACE.inlineGap,
            flexWrap: { xs: 'wrap', sm: 'nowrap' },
            minWidth: 0,
          }}
        >
          <OwButton
            intent="secondary"
            size="small"
            startIcon={<AddRoundedIcon />}
            disabled={disabled}
            data-testid="company-add-applicant-tab"
            onClick={onAddSlot}
            sx={{
              flexShrink: 0,
              whiteSpace: 'nowrap',
              minHeight: 38,
              px: { xs: '12px', sm: '16px' },
              maxWidth: '100%',
              backgroundColor: '#EDF6F5',
              color: OW09_COLORS.primary,
              borderColor: OW09_COLORS.primary,
              fontWeight: 700,
              '&:hover': disabled
                ? undefined
                : {
                    backgroundColor: '#DDF0ED',
                    borderColor: OW09_COLORS.primary,
                  },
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
              my: '4px',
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
                gap: OW09_SPACE.tightGap,
                flex: { xs: '1 1 100%', sm: 1 },
                minWidth: 0,
                overflowX: 'auto',
                scrollbarWidth: 'thin',
                order: { xs: 3, sm: 2 },
                p: '4px',
                mx: '-4px',
              }}
            >
              {summaries.map((summary, idx) => {
                const isActive = summary.slotId === activeSlotId;
                const firstName = summary.displayName.split(/\s+/)[0];
                const tabLabel = summary.hasTypedName
                  ? `${formatNumber(idx + 1)}. ${firstName}`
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
                      px: { xs: '12px', sm: '14px' },
                      minHeight: 36,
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
                            borderColor: isActive ? OW09_COLORS.primary : '#9FB3B0',
                          },
                      '&:focus-visible': {
                        outline: `2px solid ${OW09_COLORS.primary}`,
                        outlineOffset: -2,
                      },
                    }}
                  >
                    {tabLabel}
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
                gap: '6px',
                flex: { xs: '1 1 100%', sm: 1 },
                minWidth: 0,
                order: { xs: 3, sm: 2 },
                pt: { xs: '4px', sm: 0 },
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
                  gap: '8px',
                  px: '12px',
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

          <OwButton
            intent="secondary"
            size="small"
            startIcon={<PeopleOutlineRoundedIcon />}
            data-testid="company-open-roster-btn"
            onClick={() => setDrawerOpen(true)}
            sx={{
              flexShrink: 0,
              whiteSpace: 'nowrap',
              minHeight: 38,
              px: { xs: '10px', sm: '14px' },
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

export interface CompanyApplicantRosterPanelProps {
  companyName?: string | null;
  slots: readonly CompanyApplicantSlot[];
  activeSlotId: string;
  onSelectSlot: (slotId: string) => void;
  onAddSlot: () => void;
  onRemoveSlot: (slotId: string) => void;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  disabled?: boolean;
}

/**
 * Full-featured, inline, collapsible Company Applicants Roster Panel.
 * Used as the equal-width left column in the 2-column Assisted Intake workspace on desktop (lg+).
 * Scales cleanly to 100–200+ applicants via search, status filter chips, and pagination.
 */
export const CompanyApplicantRosterPanel: React.FC<CompanyApplicantRosterPanelProps> = ({
  companyName,
  slots,
  activeSlotId,
  onSelectSlot,
  onAddSlot,
  onRemoveSlot,
  collapsed = false,
  onToggleCollapsed,
  disabled = false,
}) => {
  const summaries = useMemo(
    () => slots.map((slot, idx) => summarizeApplicantSlot(slot, idx, slots.length)),
    [slots],
  );

  return (
    <Box
      data-testid="company-roster-panel"
      sx={{
        backgroundColor: OW09_COLORS.surface,
        border: `1px solid ${OW09_COLORS.studioHairline}`,
        borderRadius: `${OW09_RADIUS.card}px`,
        boxShadow: OW09_LAYOUT.cardShadow,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        height: collapsed ? 'auto' : { lg: 'calc(100vh - 232px)' },
        maxHeight: collapsed ? 'none' : { lg: 820 },
        minHeight: collapsed ? 'auto' : { lg: 480 },
      }}
    >
      <RosterPanelContent
        companyName={companyName}
        summaries={summaries}
        activeSlotId={activeSlotId}
        onSelectSlot={onSelectSlot}
        onAddSlot={onAddSlot}
        onRemoveSlot={onRemoveSlot}
        disabled={disabled}
        collapsible
        collapsed={collapsed}
        onToggleCollapsed={onToggleCollapsed}
      />
    </Box>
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
  const { t } = useLocalization();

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
      <RosterPanelContent
        companyName={companyName}
        summaries={summaries}
        activeSlotId={activeSlotId}
        onSelectSlot={onSelectSlot}
        onAddSlot={() => {
          onAddSlot();
          onClose();
        }}
        onRemoveSlot={onRemoveSlot}
        onCloseDrawer={onClose}
        closeLabel={t('close')}
      />
    </Drawer>
  );
};

interface RosterPanelContentProps {
  companyName?: string | null;
  summaries: readonly ApplicantSlotSummary[];
  activeSlotId: string;
  onSelectSlot: (slotId: string) => void;
  onAddSlot: () => void;
  onRemoveSlot: (slotId: string) => void;
  disabled?: boolean;
  onCloseDrawer?: () => void;
  closeLabel?: string;
  collapsible?: boolean;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
}

const RosterPanelContent: React.FC<RosterPanelContentProps> = ({
  companyName,
  summaries,
  activeSlotId,
  onSelectSlot,
  onAddSlot,
  onRemoveSlot,
  disabled = false,
  onCloseDrawer,
  closeLabel,
  collapsible = false,
  collapsed = false,
  onToggleCollapsed,
}) => {
  const { t, formatNumber } = useLocalization();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<BatchFilterKind>('ALL');
  const [page, setPage] = useState(0);
  const activeRowRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const activeIdx = summaries.findIndex((s) => s.slotId === activeSlotId);
    if (activeIdx >= 0 && !search.trim() && filter === 'ALL') {
      const targetPage = Math.floor(activeIdx / ROSTER_PAGE_SIZE);
      if (targetPage !== page) {
        setPage(targetPage);
        return;
      }
    }
    const raf = requestAnimationFrame(() => {
      activeRowRef.current?.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(raf);
  }, [activeSlotId, summaries.length]);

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
    <>
      {/* Header */}
      <Box
        sx={{
          px: { xs: '18px', sm: '24px' },
          py: '20px',
          borderBottom: collapsed ? 'none' : `1px solid ${OW09_COLORS.studioHairline}`,
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
          flexShrink: 0,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px' }}>
          <Box sx={{ minWidth: 0 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <Typography variant="h3" component="h2" sx={{ fontWeight: 700, color: OW09_COLORS.mainText }}>
                {t('batchRosterTitle')}
              </Typography>
              <Box
                component="span"
                className="tabular-nums"
                sx={{
                  px: '10px',
                  py: '3px',
                  borderRadius: '999px',
                  backgroundColor: OW09_COLORS.primarySoft,
                  color: OW09_COLORS.primary,
                  fontSize: '0.78125rem',
                  fontWeight: 600,
                  lineHeight: 1.35,
                  whiteSpace: 'nowrap',
                }}
              >
                {summaries.length === 1
                  ? t('batchApplicantOne', { count: formatNumber(summaries.length) })
                  : t('batchApplicantsCount', { count: formatNumber(summaries.length) })}
              </Box>
            </Box>
            <Typography
              variant="body2"
              className="tabular-nums"
              sx={{ color: OW09_COLORS.secondaryText, display: 'block', mt: '4px' }}
            >
              {companyName ? `${companyName} · ` : ''}
              {t('batchPaidCount', { count: formatNumber(paginated.counts.PAID) })}
            </Typography>
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
            {collapsible && onToggleCollapsed && (
              <IconButton
                size="small"
                data-testid="roster-collapse-toggle"
                aria-expanded={!collapsed}
                aria-label={collapsed ? t('intakeExpandRoster', { count: formatNumber(summaries.length) }) : t('intakeCollapseRoster')}
                onClick={onToggleCollapsed}
                sx={{
                  width: 34,
                  height: 34,
                  borderRadius: '10px',
                  border: `1px solid ${OW09_COLORS.studioHairline}`,
                  color: OW09_COLORS.secondaryText,
                  '&:hover': {
                    backgroundColor: OW09_COLORS.studioTintedSurface,
                    color: OW09_COLORS.primary,
                    borderColor: '#C5DDD9',
                  },
                }}
              >
                {collapsed ? (
                  <KeyboardArrowDownRoundedIcon fontSize="small" />
                ) : (
                  <KeyboardArrowUpRoundedIcon fontSize="small" />
                )}
              </IconButton>
            )}
            {onCloseDrawer && (
              <IconButton aria-label={closeLabel} onClick={onCloseDrawer} size="small">
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            )}
          </Box>
        </Box>

        {!collapsed && (
          <>
            {/* Search + pinned "+ Add applicant" action */}
            <Box sx={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
              <OwButton
                intent="primary"
                size="small"
                startIcon={<AddRoundedIcon />}
                disabled={disabled}
                data-testid="company-roster-add-applicant"
                onClick={onAddSlot}
                sx={{ whiteSpace: 'nowrap', flexShrink: 0, minHeight: 40, px: '16px' }}
              >
                {t('batchAddShort')}
              </OwButton>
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
                  htmlInput: {
                    'data-testid': 'company-roster-search',
                    'aria-label': t('batchSearchPlaceholder'),
                  },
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
                sx={{
                  '& .MuiOutlinedInput-root': {
                    minHeight: 40,
                    fontSize: '0.875rem',
                  },
                }}
              />
            </Box>

            {/* Clean inline status filter strip */}
            <Box
              role="tablist"
              aria-label={t('batchRosterTitle')}
              sx={{
                display: 'flex',
                gap: '6px',
                overflowX: 'auto',
                pb: '2px',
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
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => {
                      setFilter(opt.key);
                      setPage(0);
                    }}
                    sx={{
                      px: '12px',
                      py: '6px',
                      borderRadius: `${OW09_RADIUS.control}px`,
                      border: `1px solid ${isSelected ? OW09_COLORS.primary : 'transparent'}`,
                      backgroundColor: isSelected ? '#EDF6F5' : OW09_COLORS.surfaceSubtle,
                      color: isSelected ? OW09_COLORS.primary : OW09_COLORS.secondaryText,
                      fontFamily: 'inherit',
                      fontSize: '0.78125rem',
                      fontWeight: isSelected ? 600 : 500,
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                      cursor: 'pointer',
                      transition: 'background-color 140ms ease, color 140ms ease',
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
          </>
        )}
      </Box>

      {/* Collapsible scrollable list + pagination footer */}
      <Collapse in={!collapsed} sx={{ flex: 1, minHeight: 0, '& .MuiCollapse-wrapper': { height: '100%' }, '& .MuiCollapse-wrapperInner': { display: 'flex', flexDirection: 'column', height: '100%' } }}>
        <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
          {paginated.items.length === 0 ? (
            <Box sx={{ px: '24px', py: '48px', textAlign: 'center' }}>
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
                  ref={isActive ? activeRowRef : undefined}
                  data-testid={`roster-row-${summary.index + 1}`}
                  sx={{
                    position: 'relative',
                    display: 'flex',
                    alignItems: 'center',
                    gap: OW09_SPACE.inlineGap,
                    px: { xs: '18px', sm: '24px' },
                    py: '16px',
                    borderBottom: `1px solid ${OW09_COLORS.borderSubtle}`,
                    backgroundColor: isActive ? '#EDF6F5' : OW09_COLORS.surface,
                    transition: 'background-color 120ms ease',
                    '&::before': isActive
                      ? {
                          content: '""',
                          position: 'absolute',
                          left: 0,
                          top: 8,
                          bottom: 8,
                          width: 3,
                          borderRadius: '0 3px 3px 0',
                          backgroundColor: OW09_COLORS.primary,
                        }
                      : undefined,
                    '&:hover': {
                      backgroundColor: isActive ? '#E4F2F0' : OW09_COLORS.surfaceSubtle,
                    },
                  }}
                >
                  <Box
                    component="button"
                    type="button"
                    disabled={disabled}
                    onClick={() => onSelectSlot(summary.slotId)}
                    sx={{
                      flex: 1,
                      minWidth: 0,
                      background: 'transparent',
                      border: 'none',
                      p: 0,
                      textAlign: 'left',
                      fontFamily: 'inherit',
                      cursor: disabled ? 'not-allowed' : 'pointer',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '12px',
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
                        pt: '2px',
                        fontWeight: 700,
                        color: isActive ? OW09_COLORS.primary : OW09_COLORS.secondaryText,
                      }}
                    >
                      #{formatNumber(summary.index + 1)}
                    </Typography>
                    <Box sx={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', gap: '4px' }}>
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
                        sx={{ color: OW09_COLORS.secondaryText, lineHeight: 1.35 }}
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
                          lineHeight: 1.35,
                        }}
                      >
                        {getStatusLabel(summary)}
                      </Typography>
                    </Box>
                  </Box>

                  {summary.canRemove && (
                    <IconButton
                      size="small"
                      disabled={disabled}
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
            px: { xs: '18px', sm: '24px' },
            py: '14px',
            borderTop: `1px solid ${OW09_COLORS.studioHairline}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: OW09_SPACE.inlineGap,
            backgroundColor: OW09_COLORS.surfaceSubtle,
            flexShrink: 0,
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

          <Box sx={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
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
      </Collapse>
    </>
  );
};
