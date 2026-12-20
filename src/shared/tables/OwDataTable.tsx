import React from 'react';
import Box from '@mui/material/Box';
import Checkbox from '@mui/material/Checkbox';
import FormLabel from '@mui/material/FormLabel';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Skeleton from '@mui/material/Skeleton';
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
import CloseIcon from '@mui/icons-material/Close';
import SearchIcon from '@mui/icons-material/Search';
import { OW09_COLORS, OW09_RADIUS } from '../../design-system/tokens/ow09Tokens';
import { OwEmptyState } from '../../design-system/components/OwEmptyState';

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
 * Shared across every register in Bangladesh Office, Serbia Office, and Super Admin.
 * 14px/20px headers, 16px/24px body, 12px padding, no vertical grid lines, subtle horizontal dividers.
 */
export function OwDataTable<T>({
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
  searchDebounceMs = 300,
  searchLabel = 'Search',
  searchPlaceholder = 'Search records',
  searchAriaLabel = 'Search table records',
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
  emptyTitle = 'No records available',
  emptyDescription = 'Authorized records will appear here when available.',
  noResultsTitle = 'No matching records found',
  noResultsDescription = 'Adjust your search term or active filters to see matching records.',
  retryLabel = 'Try again',
  onResetFilters,
  resetFiltersLabel = 'Clear filters',
  hasActiveFilters = false,
  rowsPerPageLabel = 'Rows per page',
  'data-testid': testId,
}: OwDataTableProps<T>) {
  const [localSearch, setLocalSearch] = React.useState(searchValue ?? '');
  const debounceTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const onSearchChangeRef = React.useRef(onSearchChange);

  React.useEffect(() => {
    onSearchChangeRef.current = onSearchChange;
  }, [onSearchChange]);

  const clearPendingSearch = React.useCallback(() => {
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, []);

  React.useEffect(() => {
    clearPendingSearch();
    setLocalSearch(searchValue ?? '');
  }, [searchValue, clearPendingSearch]);

  React.useEffect(() => clearPendingSearch, [clearPendingSearch]);

  const handleSearchInputChange = (nextValue: string) => {
    setLocalSearch(nextValue);
    if (!onSearchChangeRef.current) return;
    clearPendingSearch();
    if (searchDebounceMs <= 0) {
      onSearchChangeRef.current(nextValue);
      return;
    }
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      onSearchChangeRef.current?.(nextValue);
    }, searchDebounceMs);
  };

  const handleSearchClear = () => {
    clearPendingSearch();
    setLocalSearch('');
    onSearchChangeRef.current?.('');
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

  const showToolbar = Boolean(onSearchChange || filterSlot || (selectedIds.length > 0 && bulkActionsSlot));

  return (
    <Box
      data-testid={testId}
      sx={{
        backgroundColor: OW09_COLORS.surface,
        border: `1px solid ${OW09_COLORS.border}`,
        borderRadius: `${OW09_RADIUS.table}px`,
        overflow: 'hidden',
      }}
    >
      {showToolbar && (
        <Box
          sx={{
            p: { xs: 3, md: 4 },
            borderBottom: `1px solid ${OW09_COLORS.borderSubtle}`,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            gap: 3,
          }}
        >
          <Box
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'flex-end',
              gap: 3,
              flex: 1,
              minWidth: { xs: '100%', md: 280 },
            }}
          >
            {onSearchChange && (
              <Box sx={{ width: { xs: '100%', sm: 260, md: 300 } }}>
                <FormLabel
                  htmlFor={testId ? `${testId}-search` : undefined}
                  sx={{ display: 'block', mb: 1.5 }}
                >
                  {searchLabel}
                </FormLabel>
                <TextField
                  id={testId ? `${testId}-search` : undefined}
                  variant="outlined"
                  hiddenLabel
                  fullWidth
                  value={localSearch}
                  onChange={(e) => handleSearchInputChange(e.target.value)}
                  placeholder={searchPlaceholder}
                  slotProps={{
                    htmlInput: { 'aria-label': searchAriaLabel },
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <SearchIcon fontSize="small" sx={{ color: OW09_COLORS.secondaryText }} />
                        </InputAdornment>
                      ),
                      endAdornment: localSearch ? (
                        <InputAdornment position="end">
                          <IconButton
                            type="button"
                            size="small"
                            edge="end"
                            aria-label={resetFiltersLabel}
                            onClick={handleSearchClear}
                            sx={{ minWidth: 32, minHeight: 32, color: OW09_COLORS.secondaryText }}
                          >
                            <CloseIcon fontSize="small" />
                          </IconButton>
                        </InputAdornment>
                      ) : undefined,
                    },
                  }}
                />
              </Box>
            )}
            {filterSlot}
          </Box>

          {selectedIds.length > 0 && bulkActionsSlot && (
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 2,
                px: 3,
                py: 1,
                borderRadius: `${OW09_RADIUS.control}px`,
                backgroundColor: OW09_COLORS.primarySoft,
              }}
            >
              <Typography variant="subtitle2" className="tabular-nums" sx={{ color: OW09_COLORS.primary }}>
                {selectedIds.length} selected
              </Typography>
              {bulkActionsSlot}
            </Box>
          )}
        </Box>
      )}

      {error ? (
        <OwEmptyState
          variant="error"
          title={error}
          actionLabel={onRetry ? retryLabel : undefined}
          onAction={onRetry}
        />
      ) : (
        <>
          <TableContainer sx={{ width: '100%', overflowX: 'auto' }}>
            <Table aria-label={testId ?? 'Data register'}>
              <TableHead>
                <TableRow>
                  {selectable && (
                    <TableCell padding="checkbox" sx={{ width: 52 }}>
                      <Checkbox
                        indeterminate={someVisibleSelected}
                        checked={allVisibleSelected}
                        onChange={(e) => handleToggleAll(e.target.checked)}
                        slotProps={{ input: { 'aria-label': 'Select all rows on page' } }}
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
                          hasActiveFilters || Boolean(searchValue) ? noResultsTitle : emptyTitle
                        }
                        description={
                          hasActiveFilters || Boolean(searchValue)
                            ? noResultsDescription
                            : emptyDescription
                        }
                        actionLabel={
                          (hasActiveFilters || Boolean(searchValue)) && onResetFilters
                            ? resetFiltersLabel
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
                          '&:hover': {
                            backgroundColor: OW09_COLORS.surfaceSubtle,
                          },
                          '&.Mui-selected': {
                            backgroundColor: OW09_COLORS.primarySoft,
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
                              slotProps={{ input: { 'aria-label': `Select row ${rowId}` } }}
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
              labelRowsPerPage={rowsPerPageLabel}
              sx={{
                borderTop: `1px solid ${OW09_COLORS.borderSubtle}`,
                '& .MuiTablePagination-selectLabel, & .MuiTablePagination-displayedRows': {
                  fontSize: '0.875rem',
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
