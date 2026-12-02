import { z } from 'zod';

/** Earliest commercially screened film (1888); allow announced films a few years ahead. */
export const MIN_RELEASE_YEAR = 1888;
export const MAX_RELEASE_YEAR = new Date().getFullYear() + 5;
export const MAX_PAGE_LIMIT = 100;

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ObjectId');

const nonEmptyString = (field: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `${field} is required`)
    .max(max, `${field} must be at most ${max} characters`);

const releaseYear = z
  .number()
  .int('releaseYear must be an integer')
  .min(MIN_RELEASE_YEAR, `releaseYear must be ${MIN_RELEASE_YEAR} or later`)
  .max(MAX_RELEASE_YEAR, `releaseYear must be ${MAX_RELEASE_YEAR} or earlier`);

const genre = z
  .array(nonEmptyString('genre', 50))
  .min(1, 'At least one genre is required')
  .max(10, 'At most 10 genres are allowed')
  // Drop case-insensitive duplicates, keeping the first spelling.
  .transform((list) => list.filter((g, i) => list.findIndex((o) => o.toLowerCase() === g.toLowerCase()) === i));

export const movieIdParamsSchema = z.object({ id: objectId });

// z.object strips unknown keys, so clients cannot set createdBy / averageRating / reviewsCount.
export const createMovieSchema = z.object({
  title: nonEmptyString('title', 200),
  releaseYear,
  genre,
  director: nonEmptyString('director', 100),
  synopsis: z.string().trim().max(2000, 'synopsis must be at most 2000 characters').optional(),
});

export const updateMovieSchema = createMovieSchema
  .partial()
  .refine((body) => Object.keys(body).length > 0, { message: 'At least one field must be provided' });

const optionalQueryString = (field: string) => z.string().trim().min(1, `${field} must not be empty`).max(100).optional();

const positiveIntFromQuery = (field: string) =>
  z.coerce.number({ error: `${field} must be a number` }).int(`${field} must be an integer`).min(1, `${field} must be at least 1`);

export const listMoviesQuerySchema = z.object({
  /** Case-insensitive exact match against any of the movie's genres. */
  genre: optionalQueryString('genre'),
  year: z.coerce
    .number({ error: 'year must be a number' })
    .int('year must be an integer')
    .min(MIN_RELEASE_YEAR)
    .max(MAX_RELEASE_YEAR)
    .optional(),
  /** Case-insensitive substring match on title or director. */
  search: optionalQueryString('search'),
  page: positiveIntFromQuery('page').default(1),
  limit: positiveIntFromQuery('limit').max(MAX_PAGE_LIMIT, `limit must be at most ${MAX_PAGE_LIMIT}`).default(10),
});

export type MovieIdParams = z.infer<typeof movieIdParamsSchema>;
export type CreateMovieInput = z.infer<typeof createMovieSchema>;
export type UpdateMovieInput = z.infer<typeof updateMovieSchema>;
export type ListMoviesQuery = z.infer<typeof listMoviesQuerySchema>;
