import { Types } from 'mongoose';
import { Movie } from '../models/movie.model';
import { Review, type ReviewDocument } from '../models/review.model';
import { User } from '../models/user.model';
import { buildPagination, type Pagination } from '../schemas/common.schema';
import type { CreateReviewInput, ListReviewsQuery, UpdateReviewInput } from '../schemas/review.schema';
import { AppError } from '../utils/AppError';
import { getMovieById } from './movie.service';

export interface ReviewList {
  reviews: ReviewDocument[];
  pagination: Pagination;
}

export interface RatingStats {
  averageRating: number;
  reviewsCount: number;
}

const DUPLICATE_REVIEW_MESSAGE = 'You have already reviewed this movie';

// Expose only the author's id and email. The model is passed explicitly so
// populate doesn't depend on User being registered elsewhere.
const AUTHOR_POPULATE = { path: 'userId', select: 'email', model: User };

function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 11000;
}

/** Rounds to one decimal place (e.g. 3.666 -> 3.7). */
export function roundRating(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Recomputes averageRating / reviewsCount from the movie's reviews and stores
 * them on the movie. With no reviews the average is 0 (never NaN).
 */
export async function syncMovieRating(movieId: Types.ObjectId | string): Promise<RatingStats> {
  const id = new Types.ObjectId(movieId.toString());
  const [agg] = await Review.aggregate<{ avg: number; count: number }>([
    { $match: { movieId: id } },
    { $group: { _id: null, avg: { $avg: '$rating' }, count: { $sum: 1 } } },
  ]);

  const stats: RatingStats = agg
    ? { averageRating: roundRating(agg.avg), reviewsCount: agg.count }
    : { averageRating: 0, reviewsCount: 0 };

  await Movie.updateOne({ _id: id }, { $set: stats });
  return stats;
}

export async function createReview(movieId: string, userId: string, data: CreateReviewInput): Promise<ReviewDocument> {
  const movie = await getMovieById(movieId);

  if (await Review.exists({ movieId: movie._id, userId })) {
    throw AppError.conflict(DUPLICATE_REVIEW_MESSAGE);
  }

  let review: ReviewDocument;
  try {
    review = await Review.create({ ...data, movieId: movie._id, userId });
  } catch (err) {
    // Two concurrent requests can both pass the check above; the unique index catches the loser.
    if (isDuplicateKeyError(err)) throw AppError.conflict(DUPLICATE_REVIEW_MESSAGE);
    throw err;
  }

  await syncMovieRating(movie._id);
  return review;
}

export async function listMovieReviews(movieId: string, { page, limit }: ListReviewsQuery): Promise<ReviewList> {
  const movie = await getMovieById(movieId);
  const filter = { movieId: movie._id };

  const [reviews, total] = await Promise.all([
    Review.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate(AUTHOR_POPULATE),
    Review.countDocuments(filter),
  ]);

  return { reviews, pagination: buildPagination(page, limit, total) };
}

export async function getReviewById(id: string): Promise<ReviewDocument> {
  const review = await Review.findById(id).populate(AUTHOR_POPULATE);
  if (!review) {
    throw AppError.notFound('Review not found');
  }
  return review;
}

/** Loads the review and verifies `userId` wrote it (404 if missing, 403 if not the author). */
async function getOwnedReview(id: string, userId: string): Promise<ReviewDocument> {
  const review = await Review.findById(id);
  if (!review) {
    throw AppError.notFound('Review not found');
  }
  if (!review.userId.equals(userId)) {
    throw AppError.forbidden('Only the author of this review can modify it');
  }
  return review;
}

export async function updateReview(id: string, userId: string, data: UpdateReviewInput): Promise<ReviewDocument> {
  const review = await getOwnedReview(id, userId);
  review.set(data);
  await review.save();
  await syncMovieRating(review.movieId);
  return review;
}

export async function deleteReview(id: string, userId: string): Promise<void> {
  const review = await getOwnedReview(id, userId);
  await review.deleteOne();
  await syncMovieRating(review.movieId);
}
