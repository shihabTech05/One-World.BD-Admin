export const DEFAULT_TABLE_ROWS_PER_PAGE = 10;

export function clampPageIndex(
  page: number,
  totalCount: number,
  rowsPerPage: number = DEFAULT_TABLE_ROWS_PER_PAGE,
): number {
  const safeRowsPerPage = Math.max(1, Math.floor(rowsPerPage));
  const safeTotal = Math.max(0, Math.floor(totalCount));
  if (safeTotal === 0) return 0;
  const maxPage = Math.max(0, Math.ceil(safeTotal / safeRowsPerPage) - 1);
  const normalized = Number.isFinite(page) ? Math.max(0, Math.floor(page)) : 0;
  return Math.min(normalized, maxPage);
}

export function paginateRows<T>(
  rows: readonly T[],
  page: number,
  rowsPerPage: number = DEFAULT_TABLE_ROWS_PER_PAGE,
): {
  safePage: number;
  rowsPerPage: number;
  totalCount: number;
  items: T[];
} {
  const safeRowsPerPage = Math.max(1, Math.floor(rowsPerPage));
  const totalCount = rows.length;
  const safePage = clampPageIndex(page, totalCount, safeRowsPerPage);
  const start = safePage * safeRowsPerPage;
  return {
    safePage,
    rowsPerPage: safeRowsPerPage,
    totalCount,
    items: rows.slice(start, start + safeRowsPerPage),
  };
}
