import { Router } from 'express';
import * as reviewController from '../controllers/review.controller';
import { verifyAccessToken } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import {
  createReviewSchema,
  listReviewsQuerySchema,
  movieReviewsParamsSchema,
  reviewIdParamsSchema,
  updateReviewSchema,
} from '../schemas/review.schema';

/**
 * @openapi
 * components:
 *   schemas:
 *     Review:
 *       type: object
 *       properties:
 *         _id: { type: string, example: 665f1c2e8b3e4a00123456aa }
 *         movieId: { type: string, example: 665f1c2e8b3e4a0012345679 }
 *         userId: { type: string, description: Id of the review's author, example: 665f1c2e8b3e4a0012345678 }
 *         rating: { type: integer, minimum: 1, maximum: 5, example: 4 }
 *         comment: { type: string, example: Mind-bending and beautifully shot. }
 *         createdAt: { type: string, format: date-time }
 *         updatedAt: { type: string, format: date-time }
 *     ReviewAuthor:
 *       type: object
 *       description: The review's author (populated; only id and email are exposed)
 *       properties:
 *         _id: { type: string, example: 665f1c2e8b3e4a0012345678 }
 *         email: { type: string, format: email, example: eliav@example.com }
 *     ReviewWithAuthor:
 *       type: object
 *       description: A review as returned by the read endpoints, with `userId` populated.
 *       properties:
 *         _id: { type: string, example: 665f1c2e8b3e4a00123456aa }
 *         movieId: { type: string, example: 665f1c2e8b3e4a0012345679 }
 *         userId: { $ref: '#/components/schemas/ReviewAuthor' }
 *         rating: { type: integer, minimum: 1, maximum: 5, example: 4 }
 *         comment: { type: string, example: Mind-bending and beautifully shot. }
 *         createdAt: { type: string, format: date-time }
 *         updatedAt: { type: string, format: date-time }
 *     ReviewInput:
 *       type: object
 *       required: [rating, comment]
 *       properties:
 *         rating: { type: integer, minimum: 1, maximum: 5, example: 4 }
 *         comment: { type: string, minLength: 1, maxLength: 2000, example: Mind-bending and beautifully shot. }
 *     ReviewUpdateInput:
 *       type: object
 *       minProperties: 1
 *       description: rating and/or comment (at least one).
 *       properties:
 *         rating: { type: integer, minimum: 1, maximum: 5, example: 5 }
 *         comment: { type: string, minLength: 1, maxLength: 2000, example: Even better the second time. }
 *     ReviewResponse:
 *       type: object
 *       properties:
 *         review: { $ref: '#/components/schemas/Review' }
 *     ReviewListResponse:
 *       type: object
 *       properties:
 *         reviews:
 *           type: array
 *           items: { $ref: '#/components/schemas/ReviewWithAuthor' }
 *         pagination: { $ref: '#/components/schemas/Pagination' }
 *   parameters:
 *     MovieIdForReviews:
 *       in: path
 *       name: movieId
 *       required: true
 *       description: Movie ObjectId
 *       schema: { type: string, pattern: '^[0-9a-fA-F]{24}$' }
 *     ReviewId:
 *       in: path
 *       name: id
 *       required: true
 *       description: Review ObjectId
 *       schema: { type: string, pattern: '^[0-9a-fA-F]{24}$' }
 *   responses:
 *     ReviewNotFound:
 *       description: Review not found
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/Error' }
 */

/** Mounted at /api/movies/:movieId/reviews (mergeParams exposes :movieId). */
export const movieReviewsRouter = Router({ mergeParams: true });

/**
 * @openapi
 * /api/movies/{movieId}/reviews:
 *   post:
 *     summary: Review a movie
 *     description: >
 *       The authenticated user becomes the review's author. Each user may review a movie once.
 *       The movie's `averageRating` and `reviewsCount` are recalculated.
 *     tags: [Reviews]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - $ref: '#/components/parameters/MovieIdForReviews'
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/ReviewInput' }
 *     responses:
 *       201:
 *         description: Review created
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/ReviewResponse' }
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       404: { $ref: '#/components/responses/MovieNotFound' }
 *       409:
 *         description: The user has already reviewed this movie
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 *   get:
 *     summary: List a movie's reviews (paginated)
 *     description: Public. Results are sorted newest first; each review includes its author's id and email.
 *     tags: [Reviews]
 *     parameters:
 *       - $ref: '#/components/parameters/MovieIdForReviews'
 *       - in: query
 *         name: page
 *         schema: { type: integer, minimum: 1, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, minimum: 1, maximum: 100, default: 10 }
 *     responses:
 *       200:
 *         description: A page of reviews
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/ReviewListResponse' }
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       404: { $ref: '#/components/responses/MovieNotFound' }
 */
movieReviewsRouter.post(
  '/',
  verifyAccessToken,
  validate({ params: movieReviewsParamsSchema, body: createReviewSchema }),
  reviewController.create,
);
movieReviewsRouter.get(
  '/',
  validate({ params: movieReviewsParamsSchema, query: listReviewsQuerySchema }),
  reviewController.listForMovie,
);

/** Mounted at /api/reviews. */
export const reviewsRouter = Router();

/**
 * @openapi
 * /api/reviews/{id}:
 *   get:
 *     summary: Get a review by id
 *     description: Public. Includes the author's id and email.
 *     tags: [Reviews]
 *     parameters:
 *       - $ref: '#/components/parameters/ReviewId'
 *     responses:
 *       200:
 *         description: The review
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 review: { $ref: '#/components/schemas/ReviewWithAuthor' }
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       404: { $ref: '#/components/responses/ReviewNotFound' }
 *   put:
 *     summary: Update a review (author only)
 *     description: The parent movie's `averageRating` and `reviewsCount` are recalculated.
 *     tags: [Reviews]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - $ref: '#/components/parameters/ReviewId'
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/ReviewUpdateInput' }
 *     responses:
 *       200:
 *         description: The updated review
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/ReviewResponse' }
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/ReviewNotFound' }
 *   delete:
 *     summary: Delete a review (author only)
 *     description: The parent movie's `averageRating` and `reviewsCount` are recalculated.
 *     tags: [Reviews]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - $ref: '#/components/parameters/ReviewId'
 *     responses:
 *       204:
 *         description: Review deleted
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/ReviewNotFound' }
 */
reviewsRouter.get('/:id', validate({ params: reviewIdParamsSchema }), reviewController.getById);
reviewsRouter.put(
  '/:id',
  verifyAccessToken,
  validate({ params: reviewIdParamsSchema, body: updateReviewSchema }),
  reviewController.update,
);
reviewsRouter.delete('/:id', verifyAccessToken, validate({ params: reviewIdParamsSchema }), reviewController.remove);
