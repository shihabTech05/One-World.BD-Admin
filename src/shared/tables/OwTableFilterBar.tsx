import React from 'react';
import Box from '@mui/material/Box';
import Collapse from '@mui/material/Collapse';
import FormLabel from '@mui/material/FormLabel';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import FilterListRoundedIcon from '@mui/icons-material/FilterListRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import { OwButton } from '../../design-system/components/OwButton';
import { OW09_COLORS, OW09_RADIUS, OW09_SPACE } from '../../design-system/tokens/ow09Tokens';
import { OwSelectField, type OwSelectOption } from '../forms/OwSelectField';
import { useLocalization } from '../../localization/LocalizationContext';

export interface OwTableFilterDefinition {
  id: string;
  label: string;
  value: string;
  options: OwSelectOption[];
  onChange: (value: string) => void;
  minWidth?: number;
  /** Value treated as "not filtered" when counting active filters. Defaults to `'ALL'`. */
  defaultValue?: string;
}

export interface OwTableTabDefinition {
  value: string;
  label: string;
  count?: number;
  'data-testid'?: string;
}

export interface OwTableFilterBarProps {
  title?: string;
  countLabel?: string;
  headerActions?: React.ReactNode;
  tabs?: OwTableTabDefinition[];
  activeTab?: string;
  onTabChange?: (value: string) => void;
  searchId?: string;
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  /** Optional pre-wired search input (e.g. debounced TextField from OwDataTable). */
  searchInputNode?: React.ReactNode;
  searchLabel?: string;
  searchPlaceholder?: string;
  searchAriaLabel?: string;
  filters?: OwTableFilterDefinition[];
  filterSlot?: React.ReactNode;
  bulkActionsSlot?: React.ReactNode;
  selectedCount?: number;
  hasActiveFilters?: boolean;
  onResetFilters?: () => void;
  resetFiltersLabel?: string;
  filtersToggleLabel?: string;
  clearSearchAriaLabel?: string;
  onClearSearch?: () => void;
  /** Collapse filter dropdowns behind a Filter toggle button on both desktop and mobile. */
  collapsibleFilters?: boolean;
  defaultFiltersOpen?: boolean;
  /** Remove bottom border when rendered inside a drawer or panel. */
  variant?: 'toolbar' | 'inline';
}

/**
 * Reusable Table Header, Underline Status Tabs, Compact Search, and Collapsible Filter Panel.
 */
export const OwTableFilterBar: React.FC<OwTableFilterBarProps> = ({
  title,
  countLabel,
  headerActions,
  tabs,
  activeTab,
  onTabChange,
  searchId,
  searchValue = '',
  onSearchChange,
  searchInputNode,
  searchLabel = 'Search',
  searchPlaceholder = 'Search records',
  searchAriaLabel = 'Search table records',
  filters = [],
  filterSlot,
  bulkActionsSlot,
  selectedCount = 0,
  hasActiveFilters = false,
  onResetFilters,
  resetFiltersLabel = 'Clear filters',
  filtersToggleLabel,
  clearSearchAriaLabel = 'Clear search',
  onClearSearch,
  collapsibleFilters = true,
  defaultFiltersOpen = false,
  variant = 'toolbar',
}) => {
  const { t, formatNumber } = useLocalization();
  const effectiveFiltersToggleLabel = filtersToggleLabel ?? t('filterButtonLabel');
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const [filtersOpen, setFiltersOpen] = React.useState(defaultFiltersOpen);

  const hasSearch = Boolean(searchInputNode || onSearchChange);
  const activeFilterCount = filters.filter((f) => f.value !== (f.defaultValue ?? 'ALL')).length;
  const hasAnyFilterControls = filters.length > 0 || Boolean(filterSlot);
  const hasTabs = Boolean(tabs && tabs.length > 0);
  const hasHeaderBar = Boolean(title || countLabel || hasSearch || hasAnyFilterControls || headerActions);
  const showClearAction = Boolean(onResetFilters && (hasActiveFilters || activeFilterCount > 0));
  const useCollapsible = collapsibleFilters || isMobile;

  const handleClearSearch = () => {
    if (onClearSearch) {
      onClearSearch();
    } else if (onSearchChange) {
      onSearchChange('');
    }
  };

  const compactSearchControl = hasSearch ? (
    <Box
      sx={{
        flex: { xs: '1 1 0%', sm: '0 0 324px' },
        minWidth: { xs: 0, sm: 260 },
        maxWidth: { xs: '100%', sm: 340 },
      }}
    >
      {searchInputNode ?? (
        <>
          <FormLabel
            htmlFor={searchId}
            sx={{
              position: 'absolute',
              width: '1px',
              height: '1px',
              p: 0,
              m: '-1px',
              overflow: 'hidden',
              clip: 'rect(0 0 0 0)',
              clipPath: 'inset(50%)',
              border: 0,
              whiteSpace: 'nowrap',
            }}
          >
            {searchLabel}
          </FormLabel>
          <TextField
            id={searchId}
            variant="outlined"
            hiddenLabel
            size="small"
            fullWidth
            value={searchValue}
            onChange={(e) => onSearchChange?.(e.target.value)}
            placeholder={searchPlaceholder}
            slotProps={{
              htmlInput: { 'aria-label': searchAriaLabel },
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchRoundedIcon fontSize="small" sx={{ color: OW09_COLORS.secondaryText }} />
                  </InputAdornment>
                ),
                endAdornment: searchValue ? (
                  <InputAdornment position="end">
                    <IconButton
                      type="button"
                      size="small"
                      edge="end"
                      aria-label={clearSearchAriaLabel}
                      onClick={handleClearSearch}
                      sx={{ minWidth: 40, minHeight: 40, mr: '-6px', color: OW09_COLORS.secondaryText }}
                    >
                      <CloseRoundedIcon fontSize="small" />
                    </IconButton>
                  </InputAdornment>
                ) : undefined,
              },
            }}
            sx={{
              '& .MuiOutlinedInput-root': {
                minHeight: 44,
                fontSize: '0.875rem',
                backgroundColor: OW09_COLORS.surface,
              },
            }}
          />
        </>
      )}
    </Box>
  ) : null;

  const filterToggleButton =
    useCollapsible && hasAnyFilterControls ? (
      <OwButton
        data-testid="table-filter-toggle-btn"
        size="medium"
        intent="secondary"
        startIcon={<FilterListRoundedIcon fontSize="small" />}
        onClick={() => setFiltersOpen((prev) => !prev)}
        aria-expanded={filtersOpen}
        sx={{
          whiteSpace: 'nowrap',
          flexShrink: 0,
          minHeight: 44,
          px: '14px',
          borderColor:
            filtersOpen || activeFilterCount > 0 ? OW09_COLORS.primary : OW09_COLORS.border,
          backgroundColor:
            filtersOpen || activeFilterCount > 0 ? OW09_COLORS.primarySoft : OW09_COLORS.surface,
          color:
            filtersOpen || activeFilterCount > 0 ? OW09_COLORS.primary : OW09_COLORS.mainText,
          fontWeight: filtersOpen || activeFilterCount > 0 ? 600 : 500,
          '&:hover': {
            borderColor: OW09_COLORS.primary,
            backgroundColor: OW09_COLORS.primarySoft,
          },
        }}
      >
        <span>{effectiveFiltersToggleLabel}</span>
        {activeFilterCount > 0 && (
          <Box
            component="span"
            className="tabular-nums"
            sx={{
              ml: '6px',
              px: '6px',
              py: '1px',
              minWidth: 20,
              borderRadius: '999px',
              backgroundColor: OW09_COLORS.primary,
              color: '#FFFFFF',
              fontSize: '0.75rem',
              lineHeight: '1.1rem',
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {formatNumber(activeFilterCount)}
          </Box>
        )}
      </OwButton>
    ) : null;

  const renderExpandedFilterGrid = () => (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'flex-end',
        gap: OW09_SPACE.controlGap,
      }}
    >
      {filters.map((filter) => (
        <Box
          key={filter.id}
          sx={{
            flex: { xs: '1 1 100%', sm: '1 1 220px', lg: '0 1 268px' },
            minWidth: 0,
          }}
        >
          <OwSelectField
            id={filter.id}
            label={filter.label}
            value={filter.value}
            options={filter.options}
            onChange={filter.onChange}
            fullWidth
          />
        </Box>
      ))}
      {filterSlot}
      {showClearAction && (
        <Box
          sx={{
            ml: { xs: 0, sm: 'auto' },
            display: 'flex',
            justifyContent: 'flex-end',
            width: { xs: '100%', sm: 'auto' },
          }}
        >
          <OwButton
            size="small"
            intent="secondary"
            onClick={onResetFilters}
            sx={{ whiteSpace: 'nowrap', minHeight: 44, px: '16px' }}
          >
            {resetFiltersLabel}
          </OwButton>
        </Box>
      )}
    </Box>
  );

  return (
    <Box
      sx={{
        borderBottom: variant === 'toolbar' && !hasTabs ? `1px solid ${OW09_COLORS.studioHairline}` : 'none',
      }}
    >
      {/* Row 1 — Unified Table Card Header: Title + count pill | Compact search + Filter toggle */}
      {hasHeaderBar && (
        <Box
          sx={{
            px: variant === 'toolbar' ? OW09_SPACE.toolbarPadX : 0,
            py: variant === 'toolbar' ? OW09_SPACE.toolbarPadY : 0,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: OW09_SPACE.controlGap,
            borderBottom:
              variant === 'toolbar' && (hasTabs || (!useCollapsible && hasAnyFilterControls))
                ? `1px solid ${OW09_COLORS.studioHairline}`
                : 'none',
          }}
        >
          {/* Left cluster: Table Title + soft count badge */}
          {(title || countLabel) && (
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '10px',
                minWidth: 0,
              }}
            >
              {title && (
                <Typography
                  variant="h3"
                  component="h2"
                  sx={{ fontWeight: 600, color: OW09_COLORS.mainText, letterSpacing: '-0.01em' }}
                >
                  {title}
                </Typography>
              )}
              {countLabel && (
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
                  {countLabel}
                </Box>
              )}
            </Box>
          )}

          {/* Right cluster: Compact search + Filter toggle + optional real header actions */}
          {(compactSearchControl || filterToggleButton || headerActions) && (
            <Box
              sx={{
                display: 'flex',
                flexWrap: { xs: 'nowrap', md: 'wrap' },
                alignItems: 'center',
                gap: OW09_SPACE.inlineGap,
                minWidth: 0,
                width: { xs: '100%', md: 'auto' },
                flex: title || countLabel ? { xs: '1 1 100%', md: '0 1 auto' } : { xs: '1 1 100%', md: '1 1 auto' },
                justifyContent: { xs: 'stretch', md: 'flex-end' },
              }}
            >
              {compactSearchControl}
              {filterToggleButton}
              {headerActions}
            </Box>
          )}
        </Box>
      )}

      {/* Non-collapsible fallback mode (when caller explicitly opts out on desktop) */}
      {!useCollapsible && hasAnyFilterControls && (
        <Box
          sx={{
            px: variant === 'toolbar' ? OW09_SPACE.toolbarPadX : 0,
            py: '16px',
            backgroundColor: OW09_COLORS.surfaceSubtle,
            borderBottom: hasTabs ? `1px solid ${OW09_COLORS.studioHairline}` : 'none',
          }}
        >
          {renderExpandedFilterGrid()}
        </Box>
      )}

      {/* Row 2 — Inline Underline Status Tabs inside the table card */}
      {hasTabs && (
        <Box
          role="tablist"
          aria-label={title ?? t('bdColReviewStatus')}
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: { xs: '4px', md: '8px' },
            px: variant === 'toolbar' ? { xs: '12px', md: '20px' } : 0,
            overflowX: 'auto',
            scrollbarWidth: 'none',
            '&::-webkit-scrollbar': { display: 'none' },
            borderBottom: `1px solid ${OW09_COLORS.studioHairline}`,
            backgroundColor: OW09_COLORS.surface,
          }}
        >
          {tabs!.map((tab) => {
            const isActive = activeTab === tab.value;
            return (
              <Box
                key={tab.value}
                component="button"
                type="button"
                role="tab"
                data-testid={tab['data-testid']}
                aria-selected={isActive}
                onClick={() => onTabChange?.(tab.value)}
                sx={{
                  position: 'relative',
                  appearance: 'none',
                  border: 'none',
                  background: 'transparent',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  px: '12px',
                  py: '13px',
                  minHeight: 46,
                  fontFamily: 'inherit',
                  fontSize: '0.84375rem',
                  fontWeight: isActive ? 600 : 500,
                  color: isActive ? OW09_COLORS.primary : OW09_COLORS.secondaryText,
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                  transition: 'color 140ms ease',
                  '&:hover': {
                    color: isActive ? OW09_COLORS.primary : OW09_COLORS.mainText,
                  },
                  '&:focus-visible': {
                    outline: `2px solid ${OW09_COLORS.focus}`,
                    outlineOffset: '-2px',
                    borderRadius: '8px 8px 0 0',
                  },
                  '&::after': isActive
                    ? {
                        content: '""',
                        position: 'absolute',
                        left: 10,
                        right: 10,
                        bottom: 0,
                        height: '2.5px',
                        borderRadius: '2px 2px 0 0',
                        backgroundColor: OW09_COLORS.primary,
                      }
                    : undefined,
                }}
              >
                <span>{tab.label}</span>
                {typeof tab.count === 'number' && (
                  <Box
                    component="span"
                    className="tabular-nums"
                    sx={{
                      px: '7px',
                      py: '2px',
                      minWidth: 22,
                      borderRadius: '6px',
                      fontSize: '0.75rem',
                      lineHeight: '1.1rem',
                      fontWeight: 600,
                      backgroundColor: isActive
                        ? OW09_COLORS.primarySoft
                        : OW09_COLORS.studioBadgeMuted,
                      color: isActive ? OW09_COLORS.primary : OW09_COLORS.secondaryText,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {formatNumber(tab.count)}
                  </Box>
                )}
              </Box>
            );
          })}
        </Box>
      )}

      {/* Row 3 — Collapsible Filter Drawer (Desktop & Mobile) */}
      {useCollapsible && hasAnyFilterControls && (
        <Collapse in={filtersOpen} unmountOnExit>
          <Box
            data-testid="table-filter-panel"
            sx={{
              px: variant === 'toolbar' ? OW09_SPACE.toolbarPadX : 0,
              py: '18px',
              backgroundColor: OW09_COLORS.surfaceSubtle,
              borderBottom: `1px solid ${OW09_COLORS.studioHairline}`,
            }}
          >
            {renderExpandedFilterGrid()}
          </Box>
        </Collapse>
      )}

      {/* Bulk actions bar (only when rows selected) */}
      {selectedCount > 0 && bulkActionsSlot && (
        <Box
          sx={{
            px: variant === 'toolbar' ? OW09_SPACE.toolbarPadX : 0,
            py: '10px',
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: OW09_SPACE.inlineGap,
            backgroundColor: OW09_COLORS.primarySoft,
            borderBottom: `1px solid ${OW09_COLORS.studioHairline}`,
          }}
        >
          <Typography variant="subtitle2" className="tabular-nums" sx={{ color: OW09_COLORS.primary }}>
            {t('tableSelectedCount').replace('{count}', formatNumber(selectedCount))}
          </Typography>
          {bulkActionsSlot}
        </Box>
      )}
    </Box>
  );
};
