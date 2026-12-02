import { z } from 'zod';
import { MAX_RATING, MIN_RATING } from '../models/review.model';
import { objectId, paginationQueryShape } from './common.schema';

export const MAX_COMMENT_LENGTH = 2000;

const rating = z
  .number({ error: 'rating must be a number' })
  .int('rating must be an integer')
  .min(MIN_RATING, `rating must be at least ${MIN_RATING}`)
  .max(MAX_RATING, `rating must be at most ${MAX_RATING}`);

const comment = z
  .string({ error: 'comment must be a string' })
  .trim()
  .min(1, 'comment is required')
  .max(MAX_COMMENT_LENGTH, `comment must be at most ${MAX_COMMENT_LENGTH} characters`);

export const movieReviewsParamsSchema = z.object({ movieId: objectId });
export const reviewIdParamsSchema = z.object({ id: objectId });

// z.object strips unknown keys, so clients cannot set movieId / userId.
export const createReviewSchema = z.object({ rating, comment });

export const updateReviewSchema = createReviewSchema
  .partial()
  .refine((body) => Object.keys(body).length > 0, { message: 'At least one field must be provided' });

export const listReviewsQuerySchema = z.object(paginationQueryShape);

export type MovieReviewsParams = z.infer<typeof movieReviewsParamsSchema>;
export type ReviewIdParams = z.infer<typeof reviewIdParamsSchema>;
export type CreateReviewInput = z.infer<typeof createReviewSchema>;
export type UpdateReviewInput = z.infer<typeof updateReviewSchema>;
export type ListReviewsQuery = z.infer<typeof listReviewsQuerySchema>;
