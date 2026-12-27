import React from 'react';
import Box from '@mui/material/Box';
import Checkbox from '@mui/material/Checkbox';
import FormLabel from '@mui/material/FormLabel';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TablePagination from '@mui/material/TablePagination';
import TableRow from '@mui/material/TableRow';
import TableSortLabel from '@mui/material/TableSortLabel';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import { OW09_RADIUS, OW09_SPACE } from '../../design-system/tokens/ow09Tokens';
import { OW09_VAR } from '../../design-system/tokens/workspaceThemes';
import { OwEmptyState } from '../../design-system/components/OwEmptyState';
import { useLocalization } from '../../localization/LocalizationContext';
import {
  DEFAULT_SEARCH_DEBOUNCE_MS,
  createSearchDebounceController,
} from './searchDebounce';
import {
  OwTableFilterBar,
  type OwTableFilterDefinition,
  type OwTableTabDefinition,
} from './OwTableFilterBar';

export type { OwTableFilterDefinition, OwTableTabDefinition };

export interface OwTableColumn<T> {
  id: string;
  label: string;
  align?: 'left' | 'right' | 'center';
  minWidth?: number;
  sortable?: boolean;
  hideOnMobile?: boolean;
  render: (row: T) => React.ReactNode;
}

export interface OwDataTableProps<T> {
  title?: string;
  countLabel?: string;
  headerActions?: React.ReactNode;
  tabs?: OwTableTabDefinition[];
  activeTab?: string;
  onTabChange?: (value: string) => void;
  collapsibleFilters?: boolean;
  defaultFiltersOpen?: boolean;
  rows: T[];
  columns: OwTableColumn<T>[];
  getRowId: (row: T) => string;
  totalCount: number;
  page: number;
  rowsPerPage: number;
  onPageChange: (page: number) => void;
  onRowsPerPageChange?: (rowsPerPage: number) => void;
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  searchDebounceMs?: number;
  searchLabel?: string;
  searchPlaceholder?: string;
  searchAriaLabel?: string;
  /** Declarative reusable filters rendered behind a clean collapsible Filter toggle panel. */
  filters?: OwTableFilterDefinition[];
  filtersToggleLabel?: string;
  filterSlot?: React.ReactNode;
  bulkActionsSlot?: React.ReactNode;
  sortBy?: string;
  sortDirection?: 'asc' | 'desc';
  onSortChange?: (columnId: string) => void;
  selectable?: boolean;
  selectedIds?: string[];
  onSelectionChange?: (ids: string[]) => void;
  onRowClick?: (row: T) => void;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  noResultsTitle?: string;
  noResultsDescription?: string;
  retryLabel?: string;
  onResetFilters?: () => void;
  resetFiltersLabel?: string;
  hasActiveFilters?: boolean;
  rowsPerPageLabel?: string;
  'data-testid'?: string;
}

/**
 * Unified MUI Table Architecture (CMP-TBL-01).
 * Uses desktop data grid on md+ and automatically converts rows into clean, scannable
 * cards on mobile viewports (< md), paired with the unified OwTableFilterBar.
 */
export function OwDataTable<T>({
  title,
  countLabel,
  headerActions,
  tabs,
  activeTab,
  onTabChange,
  collapsibleFilters = true,
  defaultFiltersOpen = false,
  rows,
  columns,
  getRowId,
  totalCount,
  page,
  rowsPerPage,
  onPageChange,
  onRowsPerPageChange,
  searchValue,
  onSearchChange,
  searchDebounceMs = DEFAULT_SEARCH_DEBOUNCE_MS,
  searchLabel,
  searchPlaceholder,
  searchAriaLabel,
  filters,
  filtersToggleLabel,
  filterSlot,
  bulkActionsSlot,
  sortBy,
  sortDirection = 'asc',
  onSortChange,
  selectable = false,
  selectedIds = [],
  onSelectionChange,
  onRowClick,
  loading = false,
  error = null,
  onRetry,
  emptyTitle,
  emptyDescription,
  noResultsTitle,
  noResultsDescription,
  retryLabel,
  onResetFilters,
  resetFiltersLabel,
  hasActiveFilters = false,
  rowsPerPageLabel,
  'data-testid': testId,
}: OwDataTableProps<T>) {
  const { t, formatNumber } = useLocalization();
  const resolvedSearchLabel = searchLabel ?? t('searchLabel');
  const resolvedSearchPlaceholder = searchPlaceholder ?? t('searchPlaceholder');
  const resolvedSearchAriaLabel = searchAriaLabel ?? t('searchLabel');
  const resolvedEmptyTitle = emptyTitle ?? t('noRecords');
  const resolvedEmptyDescription = emptyDescription ?? t('tableEmptyDescription');
  const resolvedNoResultsTitle = noResultsTitle ?? t('noMatchingRecords');
  const resolvedNoResultsDescription = noResultsDescription ?? t('tableNoResultsDescription');
  const resolvedRetryLabel = retryLabel ?? t('retry');
  const resolvedResetFiltersLabel = resetFiltersLabel ?? t('clearFilters');
  const resolvedRowsPerPageLabel = rowsPerPageLabel ?? t('rowsPerPage');
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const [localSearch, setLocalSearch] = React.useState(searchValue ?? '');
  const searchControllerRef = React.useRef<ReturnType<typeof createSearchDebounceController> | null>(
    null,
  );
  if (searchControllerRef.current === null) {
    searchControllerRef.current = createSearchDebounceController({
      initialValue: searchValue,
      delayMs: searchDebounceMs,
      onChange: onSearchChange,
      onLocalValueChange: setLocalSearch,
    });
  }

  React.useEffect(() => {
    searchControllerRef.current?.setCallback(onSearchChange);
  }, [onSearchChange]);

  React.useEffect(() => {
    searchControllerRef.current?.setDelay(searchDebounceMs);
  }, [searchDebounceMs]);

  React.useEffect(() => {
    searchControllerRef.current?.syncExternalValue(searchValue);
  }, [searchValue]);

  React.useEffect(() => () => searchControllerRef.current?.dispose(), []);

  const handleSearchInputChange = (nextValue: string) => {
    searchControllerRef.current?.handleInput(nextValue);
  };

  const handleSearchClear = () => {
    searchControllerRef.current?.clearNow();
  };

  const allVisibleSelected =
    rows.length > 0 && rows.every((row) => selectedIds.includes(getRowId(row)));
  const someVisibleSelected =
    rows.some((row) => selectedIds.includes(getRowId(row))) && !allVisibleSelected;

  const handleToggleAll = (checked: boolean) => {
    if (!onSelectionChange) return;
    if (checked) {
      const next = Array.from(new Set([...selectedIds, ...rows.map(getRowId)]));
      onSelectionChange(next);
    } else {
      const visibleSet = new Set(rows.map(getRowId));
      onSelectionChange(selectedIds.filter((id) => !visibleSet.has(id)));
    }
  };

  const handleToggleOne = (id: string) => {
    if (!onSelectionChange) return;
    if (selectedIds.includes(id)) {
      onSelectionChange(selectedIds.filter((item) => item !== id));
    } else {
      onSelectionChange([...selectedIds, id]);
    }
  };

  const showToolbar = Boolean(
    title ||
      countLabel ||
      headerActions ||
      (tabs && tabs.length > 0) ||
      onSearchChange ||
      (filters && filters.length > 0) ||
      filterSlot ||
      (selectedIds.length > 0 && bulkActionsSlot),
  );

  // Partition columns cleanly for mobile cards: primary header, metadata rows, and action footer.
  const actionColumn = columns.find((c) => c.id === 'action' || c.id === 'actions');
  const dataColumns = columns.filter((c) => c.id !== 'action' && c.id !== 'actions');
  const primaryColumn = dataColumns[0];
  const detailColumns = dataColumns.slice(1);

  const searchInputNode = onSearchChange ? (
    <>
      <FormLabel
        htmlFor={testId ? `${testId}-search` : undefined}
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
        {resolvedSearchLabel}
      </FormLabel>
      <TextField
        id={testId ? `${testId}-search` : undefined}
        variant="outlined"
        hiddenLabel
        size="small"
        fullWidth
        value={localSearch}
        onChange={(e) => handleSearchInputChange(e.target.value)}
        placeholder={resolvedSearchPlaceholder}
        slotProps={{
          htmlInput: { 'aria-label': resolvedSearchAriaLabel },
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <SearchRoundedIcon fontSize="small" sx={{ color: OW09_VAR.secondaryText }} />
              </InputAdornment>
            ),
            endAdornment: localSearch ? (
              <InputAdornment position="end">
                <IconButton
                  type="button"
                  size="small"
                  edge="end"
                  aria-label={resolvedResetFiltersLabel}
                  onClick={handleSearchClear}
                  sx={{ minWidth: 40, minHeight: 40, mr: '-6px', color: OW09_VAR.secondaryText }}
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
            backgroundColor: OW09_VAR.surface,
          },
        }}
      />
    </>
  ) : undefined;

  return (
    <Box
      data-testid={testId}
      sx={{
        backgroundColor: OW09_VAR.surface,
        border: `1px solid ${OW09_VAR.studioHairline}`,
        borderRadius: `${OW09_RADIUS.card}px`,
        boxShadow: OW09_VAR.cardShadow,
        overflow: 'hidden',
      }}
    >
      {showToolbar && (
        <OwTableFilterBar
          title={title}
          countLabel={countLabel}
          headerActions={headerActions}
          tabs={tabs}
          activeTab={activeTab}
          onTabChange={onTabChange}
          collapsibleFilters={collapsibleFilters}
          defaultFiltersOpen={defaultFiltersOpen}
          searchInputNode={searchInputNode}
          filters={filters}
          filterSlot={filterSlot}
          bulkActionsSlot={bulkActionsSlot}
          selectedCount={selectedIds.length}
          hasActiveFilters={hasActiveFilters}
          onResetFilters={onResetFilters}
          resetFiltersLabel={resolvedResetFiltersLabel}
          filtersToggleLabel={filtersToggleLabel}
        />
      )}

      {error ? (
        <OwEmptyState
          variant="error"
          title={error}
          actionLabel={onRetry ? resolvedRetryLabel : undefined}
          onAction={onRetry}
        />
      ) : (
        <>
          {isMobile ? (
            <Box data-testid={testId ? `${testId}-mobile-cards` : undefined}>
              {loading ? (
                <Stack spacing={0}>
                  {Array.from({ length: Math.min(rowsPerPage, 4) }).map((_, rowIndex) => (
                    <Box
                      key={`mob-sk-${rowIndex}`}
                      sx={{
                        p: '18px 16px',
                        borderBottom: `1px solid ${OW09_VAR.borderSubtle}`,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: OW09_SPACE.inlineGap,
                      }}
                    >
                      <Skeleton variant="text" width="55%" height={24} />
                      <Skeleton variant="text" width="85%" height={18} />
                      <Skeleton variant="text" width="40%" height={18} />
                    </Box>
                  ))}
                </Stack>
              ) : rows.length === 0 ? (
                <OwEmptyState
                  variant={hasActiveFilters || Boolean(searchValue) ? 'no-results' : 'empty'}
                  title={hasActiveFilters || Boolean(searchValue) ? resolvedNoResultsTitle : resolvedEmptyTitle}
                  description={
                    hasActiveFilters || Boolean(searchValue) ? resolvedNoResultsDescription : resolvedEmptyDescription
                  }
                  actionLabel={
                    (hasActiveFilters || Boolean(searchValue)) && onResetFilters
                      ? resolvedResetFiltersLabel
                      : undefined
                  }
                  onAction={onResetFilters}
                />
              ) : (
                <Stack spacing={0}>
                  {selectable && rows.length > 0 && (
                    <Box
                      sx={{
                        px: '16px',
                        py: '10px',
                        borderBottom: `1px solid ${OW09_VAR.borderSubtle}`,
                        backgroundColor: OW09_VAR.surfaceSubtle,
                        display: 'flex',
                        alignItems: 'center',
                        gap: OW09_SPACE.tightGap,
                      }}
                    >
                      <Checkbox
                        size="small"
                        indeterminate={someVisibleSelected}
                        checked={allVisibleSelected}
                        onChange={(e) => handleToggleAll(e.target.checked)}
                        slotProps={{ input: { 'aria-label': t('tableSelectAllAria') } }}
                      />
                      <Typography variant="caption" sx={{ fontWeight: 600, color: OW09_VAR.secondaryText }}>
                        {selectedIds.length > 0
                          ? t('tableSelectedCount').replace('{count}', formatNumber(selectedIds.length))
                          : t('tableSelectAllLabel')}
                      </Typography>
                    </Box>
                  )}

                  {rows.map((row, idx) => {
                    const rowId = getRowId(row);
                    const isSelected = selectedIds.includes(rowId);
                    return (
                      <Box
                        key={rowId}
                        data-testid={testId ? `${testId}-card-${rowId}` : undefined}
                        role={onRowClick ? 'button' : undefined}
                        tabIndex={onRowClick ? 0 : undefined}
                        onClick={onRowClick ? () => onRowClick(row) : undefined}
                        onKeyDown={
                          onRowClick
                            ? (e) => {
                                if (e.target !== e.currentTarget) return;
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  onRowClick(row);
                                }
                              }
                            : undefined
                        }
                        sx={{
                          p: '20px 18px',
                          borderBottom:
                            idx < rows.length - 1 ? `1px solid ${OW09_VAR.borderSubtle}` : 'none',
                          backgroundColor: isSelected
                            ? OW09_VAR.primarySoft
                            : OW09_VAR.surface,
                          cursor: onRowClick ? 'pointer' : 'default',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '14px',
                          transition: 'background-color 120ms ease',
                          '&:focus-visible': onRowClick
                            ? {
                                outline: `2px solid ${OW09_VAR.focus}`,
                                outlineOffset: '-2px',
                              }
                            : undefined,
                          '&:active': onRowClick
                            ? { backgroundColor: OW09_VAR.studioRowHover }
                            : undefined,
                        }}
                      >
                        <Box
                          sx={{
                            display: 'flex',
                            alignItems: 'flex-start',
                            justifyContent: 'space-between',
                            gap: 1.5,
                          }}
                        >
                          <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, minWidth: 0, flex: 1 }}>
                            {selectable && (
                              <Checkbox
                                size="small"
                                checked={isSelected}
                                onClick={(e) => e.stopPropagation()}
                                onChange={() => handleToggleOne(rowId)}
                                sx={{ mt: -0.5, ml: -1 }}
                                slotProps={{ input: { 'aria-label': `${t('tableSelectRowAria')} ${rowId}` } }}
                              />
                            )}
                            {primaryColumn && (
                              <Box sx={{ minWidth: 0, flex: 1, overflowWrap: 'anywhere' }}>
                                {primaryColumn.render(row)}
                              </Box>
                            )}
                          </Box>
                        </Box>

                        {detailColumns.length > 0 && (
                          <Box
                            sx={{
                              display: 'grid',
                              gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
                              gap: '10px',
                              pl: selectable ? '32px' : 0,
                            }}
                          >
                            {detailColumns.map((column) => (
                              <Box
                                key={`${rowId}-${column.id}`}
                                sx={{
                                  display: 'flex',
                                  alignItems: 'flex-start',
                                  justifyContent: 'space-between',
                                  gap: OW09_SPACE.inlineGap,
                                  minWidth: 0,
                                }}
                              >
                                  <Typography
                                    variant="caption"
                                    sx={{
                                      color: OW09_VAR.secondaryText,
                                      fontWeight: 500,
                                      flexShrink: 0,
                                      pt: 0.25,
                                    }}
                                  >
                                    {column.label}
                                  </Typography>
                                  <Box
                                    sx={{
                                      minWidth: 0,
                                      maxWidth: '68%',
                                      textAlign: 'right',
                                      overflowWrap: 'anywhere',
                                      display: 'flex',
                                      flexDirection: 'column',
                                      alignItems: 'flex-end',
                                    }}
                                  >
                                    {column.render(row)}
                                  </Box>
                                </Box>
                              ))}
                            </Box>
                          )}

                          {actionColumn && (
                            <Box
                              onClick={(e) => e.stopPropagation()}
                              sx={{
                                pt: '12px',
                                display: 'flex',
                                flexWrap: 'wrap',
                                justifyContent: 'flex-end',
                                gap: OW09_SPACE.tightGap,
                                borderTop: `1px solid ${OW09_VAR.borderSubtle}`,
                              }}
                            >
                              {actionColumn.render(row)}
                            </Box>
                          )}
                        </Box>
                      );
                    })}
                  </Stack>
                )}
              </Box>
            ) : (
              <TableContainer sx={{ width: '100%', overflowX: 'auto' }}>
                <Table
                  aria-label={title ?? testId ?? 'Data register'}
                  sx={{
                    '& .MuiTableCell-root:not(.MuiTableCell-paddingCheckbox)': {
                      padding: `${OW09_SPACE.cellY} ${OW09_SPACE.cellX}`,
                    },
                    '& .MuiTableCell-head:not(.MuiTableCell-paddingCheckbox)': {
                      paddingTop: OW09_SPACE.headCellY,
                      paddingBottom: OW09_SPACE.headCellY,
                    },
                    '& .MuiTableCell-root:first-of-type': {
                      paddingLeft: OW09_SPACE.cellEdgeX,
                    },
                    '& .MuiTableCell-root:last-of-type': {
                      paddingRight: OW09_SPACE.cellEdgeX,
                    },
                  }}
                >
                  <TableHead>
                    <TableRow>
                      {selectable && (
                        <TableCell padding="checkbox" sx={{ width: 52 }}>
                          <Checkbox
                            indeterminate={someVisibleSelected}
                            checked={allVisibleSelected}
                            onChange={(e) => handleToggleAll(e.target.checked)}
                            slotProps={{ input: { 'aria-label': t('tableSelectAllAria') } }}
                          />
                        </TableCell>
                      )}
                      {columns.map((column) => (
                        <TableCell
                          key={column.id}
                          align={column.align ?? 'left'}
                          sx={{
                            minWidth: column.minWidth,
                            display: column.hideOnMobile ? { xs: 'none', md: 'table-cell' } : undefined,
                          }}
                        >
                          {column.sortable && onSortChange ? (
                            <TableSortLabel
                              active={sortBy === column.id}
                              direction={sortBy === column.id ? sortDirection : 'asc'}
                              onClick={() => onSortChange(column.id)}
                            >
                              {column.label}
                            </TableSortLabel>
                          ) : (
                            column.label
                          )}
                        </TableCell>
                      ))}
                    </TableRow>
                  </TableHead>

                  <TableBody>
                    {loading ? (
                      Array.from({ length: Math.min(rowsPerPage, 5) }).map((_, rowIndex) => (
                        <TableRow key={`skeleton-${rowIndex}`}>
                          {selectable && (
                            <TableCell padding="checkbox">
                              <Skeleton variant="rectangular" width={20} height={20} />
                            </TableCell>
                          )}
                          {columns.map((column) => (
                            <TableCell
                              key={`sk-${rowIndex}-${column.id}`}
                              sx={{
                                display: column.hideOnMobile ? { xs: 'none', md: 'table-cell' } : undefined,
                              }}
                            >
                              <Skeleton variant="text" width="80%" height={24} />
                            </TableCell>
                          ))}
                        </TableRow>
                      ))
                    ) : rows.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={columns.length + (selectable ? 1 : 0)}
                          sx={{ p: 0, borderBottom: 'none' }}
                        >
                          <OwEmptyState
                            variant={hasActiveFilters || Boolean(searchValue) ? 'no-results' : 'empty'}
                            title={
                              hasActiveFilters || Boolean(searchValue) ? resolvedNoResultsTitle : resolvedEmptyTitle
                            }
                            description={
                              hasActiveFilters || Boolean(searchValue)
                                ? resolvedNoResultsDescription
                                : resolvedEmptyDescription
                            }
                            actionLabel={
                              (hasActiveFilters || Boolean(searchValue)) && onResetFilters
                                ? resolvedResetFiltersLabel
                                : undefined
                            }
                            onAction={onResetFilters}
                          />
                        </TableCell>
                      </TableRow>
                    ) : (
                      rows.map((row) => {
                        const rowId = getRowId(row);
                        const isSelected = selectedIds.includes(rowId);
                        return (
                          <TableRow
                            key={rowId}
                            hover
                            selected={isSelected}
                            onClick={onRowClick ? () => onRowClick(row) : undefined}
                            sx={{
                              cursor: onRowClick ? 'pointer' : 'default',
                              transition: 'background-color 120ms ease',
                              '&:hover': {
                                backgroundColor: OW09_VAR.studioRowHover,
                              },
                              '&.Mui-selected': {
                                backgroundColor: OW09_VAR.primarySoft,
                              },
                            }}
                          >
                            {selectable && (
                              <TableCell
                                padding="checkbox"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <Checkbox
                                  checked={isSelected}
                                  onChange={() => handleToggleOne(rowId)}
                                  slotProps={{ input: { 'aria-label': `${t('tableSelectRowAria')} ${rowId}` } }}
                                />
                              </TableCell>
                            )}
                            {columns.map((column) => (
                              <TableCell
                                key={`${rowId}-${column.id}`}
                                align={column.align ?? 'left'}
                                sx={{
                                  display: column.hideOnMobile
                                    ? { xs: 'none', md: 'table-cell' }
                                    : undefined,
                                }}
                              >
                                {column.render(row)}
                              </TableCell>
                            ))}
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            )}

            {!loading && totalCount > 0 && (
              <TablePagination
                component="div"
                count={totalCount}
                page={page}
                onPageChange={(_event, nextPage) => onPageChange(nextPage)}
                rowsPerPage={rowsPerPage}
                onRowsPerPageChange={
                  onRowsPerPageChange
                    ? (event) => onRowsPerPageChange(parseInt(event.target.value, 10))
                    : undefined
                }
                rowsPerPageOptions={onRowsPerPageChange ? [10, 20, 50] : [rowsPerPage]}
                labelRowsPerPage={isMobile ? '' : resolvedRowsPerPageLabel}
                sx={{
                  borderTop: `1px solid ${OW09_VAR.studioHairline}`,
                '& .MuiTablePagination-toolbar': {
                  flexWrap: 'wrap',
                  justifyContent: { xs: 'center', sm: 'flex-end' },
                  px: { xs: '12px', sm: '20px' },
                  py: '6px',
                  gap: { xs: '6px', sm: 0 },
                },
                '& .MuiTablePagination-spacer': {
                  display: { xs: 'none', sm: 'block' },
                },
                '& .MuiTablePagination-selectLabel, & .MuiTablePagination-displayedRows': {
                  fontSize: '0.84375rem',
                  fontVariantNumeric: 'tabular-nums',
                },
              }}
            />
          )}
        </>
      )}
    </Box>
  );
}
