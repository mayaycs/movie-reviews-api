import type { Request, Response } from 'express';
import type {
  CreateReviewInput,
  ListReviewsQuery,
  MovieReviewsParams,
  ReviewIdParams,
  UpdateReviewInput,
} from '../schemas/review.schema';
import * as reviewService from '../services/review.service';
import { requireUserId } from '../utils/requireUserId';

// Params / body / query are already validated & normalized by the Zod `validate` middleware.
type ReviewRequest<P, B = unknown> = Request<P, unknown, B>;

export async function create(req: ReviewRequest<MovieReviewsParams, CreateReviewInput>, res: Response): Promise<void> {
  const review = await reviewService.createReview(req.params.movieId, requireUserId(req), req.body);
  res.status(201).json({ review });
}

export async function listForMovie(req: ReviewRequest<MovieReviewsParams>, res: Response): Promise<void> {
  // Express types req.query as ParsedQs; `validate` has replaced it with the parsed Zod output.
  const result = await reviewService.listMovieReviews(req.params.movieId, req.query as unknown as ListReviewsQuery);
  res.status(200).json(result);
}

export async function getById(req: ReviewRequest<ReviewIdParams>, res: Response): Promise<void> {
  const review = await reviewService.getReviewById(req.params.id);
  res.status(200).json({ review });
}

export async function update(req: ReviewRequest<ReviewIdParams, UpdateReviewInput>, res: Response): Promise<void> {
  const review = await reviewService.updateReview(req.params.id, requireUserId(req), req.body);
  res.status(200).json({ review });
}

export async function remove(req: ReviewRequest<ReviewIdParams>, res: Response): Promise<void> {
  await reviewService.deleteReview(req.params.id, requireUserId(req));
  res.status(204).send();
}
