import { z } from 'zod';
import { objectId, paginationQueryShape } from './common.schema';

/** Earliest commercially screened film (1888); allow announced films a few years ahead. */
export const MIN_RELEASE_YEAR = 1888;
export const MAX_RELEASE_YEAR = new Date().getFullYear() + 5;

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

/** Drops case-insensitive duplicates, keeping the first spelling (and the order). */
const dedupeCaseInsensitive = (list: string[]): string[] =>
  list.filter((item, i) => list.findIndex((o) => o.toLowerCase() === item.toLowerCase()) === i);

export const MAX_GENRES = 10;
export const MAX_CAST = 50;

const genre = z
  .array(nonEmptyString('genre', 50))
  .min(1, 'At least one genre is required')
  .max(MAX_GENRES, `At most ${MAX_GENRES} genres are allowed`)
  .transform(dedupeCaseInsensitive);

// May be empty (unknown cast, animation, documentaries...). No Zod default on
// purpose: in updates an omitted cast must stay untouched, not reset to [].
const cast = z
  .array(nonEmptyString('cast member', 100))
  .max(MAX_CAST, `At most ${MAX_CAST} cast members are allowed`)
  .transform(dedupeCaseInsensitive);

export const movieIdParamsSchema = z.object({ id: objectId });

const title = nonEmptyString('title', 200);

/** `:title` route param (already URL-decoded by Express). */
export const movieTitleParamsSchema = z.object({ title });

// z.object strips unknown keys, so clients cannot set createdBy / averageRating / reviewsCount.
export const createMovieSchema = z.object({
  title,
  releaseYear,
  genre,
  director: nonEmptyString('director', 100),
  cast: cast.optional(),
  description: z.string().trim().max(2000, 'description must be at most 2000 characters').optional(),
});

export const updateMovieSchema = createMovieSchema
  .partial()
  .refine((body) => Object.keys(body).length > 0, { message: 'At least one field must be provided' });

const optionalQueryString = (field: string) => z.string().trim().min(1, `${field} must not be empty`).max(100).optional();

export const listMoviesQuerySchema = z.object({
  /** Case-insensitive exact match against any of the movie's genres. */
  genre: optionalQueryString('genre'),
  year: z.coerce
    .number({ error: 'year must be a number' })
    .int('year must be an integer')
    .min(MIN_RELEASE_YEAR)
    .max(MAX_RELEASE_YEAR)
    .optional(),
  /** Case-insensitive substring match on title, director or any cast member. */
  search: optionalQueryString('search'),
  ...paginationQueryShape,
});

export type MovieIdParams = z.infer<typeof movieIdParamsSchema>;
export type MovieTitleParams = z.infer<typeof movieTitleParamsSchema>;
export type CreateMovieInput = z.infer<typeof createMovieSchema>;
export type UpdateMovieInput = z.infer<typeof updateMovieSchema>;
export type ListMoviesQuery = z.infer<typeof listMoviesQuerySchema>;
