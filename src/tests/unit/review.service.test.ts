import { Types } from 'mongoose';
import { Movie } from '../../models/movie.model';
import { Review } from '../../models/review.model';
import { User } from '../../models/user.model';
import { listReviewsQuerySchema } from '../../schemas/review.schema';
import * as movieService from '../../services/movie.service';
import * as reviewService from '../../services/review.service';
import { AppError } from '../../utils/AppError';

const ownerId = new Types.ObjectId().toString();
const userA = new Types.ObjectId().toString();
const userB = new Types.ObjectId().toString();

const defaultQuery = listReviewsQuerySchema.parse({});

async function expectAppError(promise: Promise<unknown>, statusCode: number): Promise<void> {
  await expect(promise).rejects.toBeInstanceOf(AppError);
  await expect(promise).rejects.toMatchObject({ statusCode });
}

async function newMovieId(): Promise<string> {
  const movie = await movieService.createMovie(
    { title: 'Heat', releaseYear: 1995, genre: ['Crime'], director: 'Michael Mann' },
    ownerId,
  );
  return movie.id;
}

describe('review.service', () => {
  let movieId: string;

  beforeEach(async () => {
    movieId = await newMovieId();
  });

  // Never let a spy/mock leak into the next test, even if an assertion fails.
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('roundRating', () => {
    it.each([
      [11 / 3, 3.7],
      [8 / 3, 2.7],
      [4.25, 4.3],
      [4, 4],
    ])('rounds %d to %d', (input, expected) => {
      expect(reviewService.roundRating(input)).toBe(expected);
    });
  });

  describe('syncMovieRating', () => {
    it('returns 0 / 0 when the movie has no reviews', async () => {
      await Movie.updateOne({ _id: movieId }, { averageRating: 3, reviewsCount: 7 }); // stale values
      expect(await reviewService.syncMovieRating(movieId)).toEqual({ averageRating: 0, reviewsCount: 0 });
      const movie = await Movie.findById(movieId);
      expect(movie?.averageRating).toBe(0);
      expect(movie?.reviewsCount).toBe(0);
    });

    it('stores the rounded average and count', async () => {
      await Review.create([
        { movieId, userId: userA, rating: 5, comment: 'a' },
        { movieId, userId: userB, rating: 4, comment: 'b' },
        { movieId, userId: ownerId, rating: 4, comment: 'c' },
      ]);
      expect(await reviewService.syncMovieRating(movieId)).toEqual({ averageRating: 4.3, reviewsCount: 3 });
      expect((await Movie.findById(movieId))?.averageRating).toBe(4.3);
    });
  });

  describe('createReview', () => {
    it('creates the review and syncs the movie stats', async () => {
      const review = await reviewService.createReview(movieId, userA, { rating: 3, comment: 'ok' });
      expect(review.userId.toString()).toBe(userA);
      expect(review.movieId.toString()).toBe(movieId);
      const movie = await Movie.findById(movieId);
      expect(movie?.reviewsCount).toBe(1);
      expect(movie?.averageRating).toBe(3);
    });

    it('throws 404 for an unknown movie', async () => {
      await expectAppError(reviewService.createReview(new Types.ObjectId().toString(), userA, { rating: 3, comment: 'x' }), 404);
    });

    it('throws 409 for a second review by the same user', async () => {
      await reviewService.createReview(movieId, userA, { rating: 3, comment: 'x' });
      await expectAppError(reviewService.createReview(movieId, userA, { rating: 4, comment: 'y' }), 409);
    });

    it('the unique index rejects duplicates that bypass the service check', async () => {
      await Review.init(); // make sure indexes are built
      await Review.create({ movieId, userId: userA, rating: 3, comment: 'x' });
      await expect(Review.create({ movieId, userId: userA, rating: 4, comment: 'y' })).rejects.toMatchObject({ code: 11000 });
    });

    it('maps a duplicate-key race to 409', async () => {
      await Review.init();
      // Simulate a concurrent request: the pre-check sees no review, but one exists by insert time.
      jest.spyOn(Review, 'exists').mockResolvedValueOnce(null);
      await Review.create({ movieId, userId: userA, rating: 3, comment: 'x' });
      await expectAppError(reviewService.createReview(movieId, userA, { rating: 4, comment: 'y' }), 409);
    });
  });

  describe('listMovieReviews', () => {
    it('throws 404 for an unknown movie', async () => {
      await expectAppError(reviewService.listMovieReviews(new Types.ObjectId().toString(), defaultQuery), 404);
    });

    it('computes pagination metadata', async () => {
      await reviewService.createReview(movieId, userA, { rating: 3, comment: 'a' });
      await reviewService.createReview(movieId, userB, { rating: 4, comment: 'b' });
      const { reviews, pagination } = await reviewService.listMovieReviews(movieId, { page: 2, limit: 1 });
      expect(reviews.map((r) => r.comment)).toEqual(['a']);
      expect(pagination).toEqual({ page: 2, limit: 1, total: 2, totalPages: 2 });
    });
  });

  describe('getReviewById', () => {
    it('returns the review with the author populated (id + email only)', async () => {
      const userDoc = await User.create({ email: 'author@example.com', password: 'hash' });
      const created = await reviewService.createReview(movieId, userDoc.id, { rating: 4, comment: 'x' });
      const review = await reviewService.getReviewById(created.id);
      expect(review.toJSON().userId).toEqual({ _id: userDoc._id, email: 'author@example.com' });
    });

    it('throws 404 for an unknown review', async () => {
      await expectAppError(reviewService.getReviewById(new Types.ObjectId().toString()), 404);
    });
  });

  describe('updateReview / deleteReview', () => {
    it('updates for the author and resyncs stats', async () => {
      const review = await reviewService.createReview(movieId, userA, { rating: 2, comment: 'x' });
      const updated = await reviewService.updateReview(review.id, userA, { rating: 5 });
      expect(updated.rating).toBe(5);
      expect((await Movie.findById(movieId))?.averageRating).toBe(5);
    });

    it('throws 403 for a non-author and 404 for an unknown review', async () => {
      const review = await reviewService.createReview(movieId, userA, { rating: 2, comment: 'x' });
      await expectAppError(reviewService.updateReview(review.id, userB, { rating: 5 }), 403);
      await expectAppError(reviewService.deleteReview(review.id, userB), 403);
      await expectAppError(reviewService.updateReview(new Types.ObjectId().toString(), userA, { rating: 5 }), 404);
      await expectAppError(reviewService.deleteReview(new Types.ObjectId().toString(), userA), 404);
    });

    it('deletes for the author and resets stats to 0', async () => {
      const review = await reviewService.createReview(movieId, userA, { rating: 2, comment: 'x' });
      await reviewService.deleteReview(review.id, userA);
      expect(await Review.findById(review.id)).toBeNull();
      const movie = await Movie.findById(movieId);
      expect(movie?.averageRating).toBe(0);
      expect(movie?.reviewsCount).toBe(0);
    });
  });
});
