import { AdminPaginationDto } from './dto/admin-pagination.dto';

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 50;

export type AdminPagination = {
  page: number;
  limit: number;
  skip: number;
  take: number;
};

export function resolveAdminPagination(
  dto?: AdminPaginationDto,
): AdminPagination {
  const page = dto?.page ?? DEFAULT_PAGE;
  const limit = dto?.limit ?? DEFAULT_LIMIT;
  const skip = (page - 1) * limit;

  return {
    page,
    limit,
    skip,
    take: limit,
  };
}
