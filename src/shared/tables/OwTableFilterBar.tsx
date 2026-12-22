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

export interface OwTableFilterBarProps {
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
  /** Remove bottom border when rendered inside a drawer or panel. */
  variant?: 'toolbar' | 'inline';
}

/**
 * Reusable Table Search & Filter Bar.
 * Inline desktop toolbar with automatic collapsible filter drawer on mobile viewports (< md).
 */
export const OwTableFilterBar: React.FC<OwTableFilterBarProps> = ({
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
  variant = 'toolbar',
}) => {
  const { t } = useLocalization();
  const effectiveFiltersToggleLabel = filtersToggleLabel ?? t('filtersLabel');
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const [mobileFiltersOpen, setMobileFiltersOpen] = React.useState(false);

  const hasSearch = Boolean(searchInputNode || onSearchChange);
  const activeFilterCount = filters.filter((f) => f.value !== (f.defaultValue ?? 'ALL')).length;
  const hasAnyFilterControls = filters.length > 0 || Boolean(filterSlot);
  const showClearAction = Boolean(onResetFilters && (hasActiveFilters || activeFilterCount > 0));

  const handleClearSearch = () => {
    if (onClearSearch) {
      onClearSearch();
    } else if (onSearchChange) {
      onSearchChange('');
    }
  };

  const renderFilterControls = () => (
    <>
      {filters.map((filter) => (
        <Box
          key={filter.id}
          sx={{
            width: { xs: '100%', md: 'auto' },
            minWidth: { xs: 0, md: filter.minWidth ?? 160 },
            flex: { xs: '1 1 100%', md: '0 0 auto' },
          }}
        >
          <OwSelectField
            id={filter.id}
            label={filter.label}
            value={filter.value}
            options={filter.options}
            onChange={filter.onChange}
            fullWidth={isMobile}
            minWidth={isMobile ? undefined : filter.minWidth ?? 160}
          />
        </Box>
      ))}
      {filterSlot}
      {showClearAction && (
        <OwButton
          size="small"
          intent="text"
          onClick={onResetFilters}
          sx={{
            whiteSpace: 'nowrap',
            alignSelf: { xs: 'flex-start', md: 'flex-end' },
            minHeight: 40,
          }}
        >
          {resetFiltersLabel}
        </OwButton>
      )}
    </>
  );

  return (
    <Box
      sx={{
        px: variant === 'toolbar' ? OW09_SPACE.toolbarPadX : 0,
        py: variant === 'toolbar' ? OW09_SPACE.toolbarPadY : 0,
        borderBottom: variant === 'toolbar' ? `1px solid ${OW09_COLORS.studioHairline}` : 'none',
        display: 'flex',
        flexDirection: 'column',
        gap: OW09_SPACE.controlGap,
      }}
    >
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: OW09_SPACE.controlGap,
        }}
      >
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'flex-end',
            columnGap: OW09_SPACE.controlGap,
            rowGap: '14px',
            flex: 1,
            minWidth: 0,
          }}
        >
          {hasSearch && (
            <Box
              sx={{
                display: 'flex',
                alignItems: 'flex-end',
                gap: OW09_SPACE.inlineGap,
                width: { xs: '100%', md: 'auto' },
                flex: { xs: '1 1 100%', md: '1 1 260px' },
                maxWidth: { md: 360 },
                minWidth: { xs: 0, md: 220 },
              }}
            >
              <Box sx={{ flex: 1, minWidth: 0 }}>
                {searchInputNode ?? (
                  <>
                    <FormLabel htmlFor={searchId} sx={{ display: 'block', mb: OW09_SPACE.labelGap }}>
                      {searchLabel}
                    </FormLabel>
                    <TextField
                      id={searchId}
                      variant="outlined"
                      hiddenLabel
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
                                sx={{ minWidth: 32, minHeight: 32, color: OW09_COLORS.secondaryText }}
                              >
                                <CloseRoundedIcon fontSize="small" />
                              </IconButton>
                            </InputAdornment>
                          ) : undefined,
                        },
                      }}
                    />
                  </>
                )}
              </Box>

              {isMobile && hasAnyFilterControls && (
                <OwButton
                  size="medium"
                  intent={mobileFiltersOpen || activeFilterCount > 0 ? 'primary' : 'secondary'}
                  startIcon={<FilterListRoundedIcon fontSize="small" />}
                  onClick={() => setMobileFiltersOpen((prev) => !prev)}
                  aria-expanded={mobileFiltersOpen}
                  sx={{ whiteSpace: 'nowrap', flexShrink: 0, minHeight: 40 }}
                >
                  {activeFilterCount > 0
                    ? `${effectiveFiltersToggleLabel} (${activeFilterCount})`
                    : effectiveFiltersToggleLabel}
                </OwButton>
              )}
            </Box>
          )}

          {!isMobile && hasAnyFilterControls && renderFilterControls()}

          {isMobile && !hasSearch && hasAnyFilterControls && (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: OW09_SPACE.controlGap, width: '100%' }}>
              {renderFilterControls()}
            </Box>
          )}
        </Box>

        {selectedCount > 0 && bulkActionsSlot && (
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: OW09_SPACE.inlineGap,
              px: '16px',
              py: '8px',
              borderRadius: `${OW09_RADIUS.control}px`,
              backgroundColor: OW09_COLORS.primarySoft,
              width: { xs: '100%', sm: 'auto' },
            }}
          >
            <Typography variant="subtitle2" className="tabular-nums" sx={{ color: OW09_COLORS.primary }}>
              {selectedCount} selected
            </Typography>
            {bulkActionsSlot}
          </Box>
        )}
      </Box>

      {isMobile && hasSearch && hasAnyFilterControls && (
        <Collapse in={mobileFiltersOpen} unmountOnExit>
          <Box
            sx={{
              pt: '16px',
              borderTop: `1px solid ${OW09_COLORS.borderSubtle}`,
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
              gap: OW09_SPACE.controlGap,
            }}
          >
            {renderFilterControls()}
          </Box>
        </Collapse>
      )}
    </Box>
  );
};
