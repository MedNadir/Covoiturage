export type AdminPaginationParams = {
  page?: number;
  limit?: number;
};

export function buildPaginationSuffix(
  pagination?: AdminPaginationParams,
): string {
  const params = new URLSearchParams();
  if (pagination?.page) {
    params.set('page', String(pagination.page));
  }
  if (pagination?.limit) {
    params.set('limit', String(pagination.limit));
  }
  return params.size > 0 ? `?${params.toString()}` : '';
}
