import { z } from 'zod';

export const MAX_PAGE_LIMIT = 100;

export const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ObjectId');

/** Query-string integer >= 1 (query values arrive as strings, so coerce). */
export const positiveIntFromQuery = (field: string) =>
  z.coerce.number({ error: `${field} must be a number` }).int(`${field} must be an integer`).min(1, `${field} must be at least 1`);

/** `page` / `limit` query params shared by every paginated list endpoint. */
export const paginationQueryShape = {
  page: positiveIntFromQuery('page').default(1),
  limit: positiveIntFromQuery('limit').max(MAX_PAGE_LIMIT, `limit must be at most ${MAX_PAGE_LIMIT}`).default(10),
};

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export function buildPagination(page: number, limit: number, total: number): Pagination {
  return { page, limit, total, totalPages: Math.ceil(total / limit) };
}
