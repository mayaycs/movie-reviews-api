import { Router } from 'express';
import * as movieController from '../controllers/movie.controller';
import { verifyAccessToken } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import {
  createMovieSchema,
  listMoviesQuerySchema,
  movieIdParamsSchema,
  movieTitleParamsSchema,
  updateMovieSchema,
} from '../schemas/movie.schema';

const router = Router();

/**
 * @openapi
 * components:
 *   schemas:
 *     Movie:
 *       type: object
 *       properties:
 *         _id: { type: string, example: 665f1c2e8b3e4a0012345679 }
 *         title: { type: string, example: Inception }
 *         releaseYear: { type: integer, example: 2010 }
 *         genre:
 *           type: array
 *           items: { type: string }
 *           example: [Sci-Fi, Thriller]
 *         director: { type: string, example: Christopher Nolan }
 *         cast:
 *           type: array
 *           description: Main cast members (empty when unknown)
 *           items: { type: string }
 *           example: [Leonardo DiCaprio, Joseph Gordon-Levitt, Elliot Page]
 *         description: { type: string, example: A thief who steals corporate secrets through dream-sharing technology. }
 *         averageRating: { type: number, minimum: 0, maximum: 5, example: 4.5 }
 *         reviewsCount: { type: integer, minimum: 0, example: 2 }
 *         createdBy: { type: string, description: Id of the user who created the movie, example: 665f1c2e8b3e4a0012345678 }
 *         createdAt: { type: string, format: date-time }
 *         updatedAt: { type: string, format: date-time }
 *     MovieInput:
 *       type: object
 *       required: [title, releaseYear, genre, director]
 *       properties:
 *         title: { type: string, minLength: 1, maxLength: 200, example: Inception }
 *         releaseYear: { type: integer, minimum: 1888, example: 2010 }
 *         genre:
 *           type: array
 *           minItems: 1
 *           maxItems: 10
 *           items: { type: string, minLength: 1, maxLength: 50 }
 *           example: [Sci-Fi, Thriller]
 *         director: { type: string, minLength: 1, maxLength: 100, example: Christopher Nolan }
 *         cast:
 *           type: array
 *           description: Optional, defaults to []. Duplicates are removed case-insensitively.
 *           maxItems: 50
 *           items: { type: string, minLength: 1, maxLength: 100 }
 *           example: [Leonardo DiCaprio, Joseph Gordon-Levitt, Elliot Page]
 *         description: { type: string, maxLength: 2000, example: A thief who steals corporate secrets through dream-sharing technology. }
 *     MovieUpdateInput:
 *       type: object
 *       minProperties: 1
 *       description: Any subset of the movie fields (at least one).
 *       properties:
 *         title: { type: string, minLength: 1, maxLength: 200 }
 *         releaseYear: { type: integer, minimum: 1888 }
 *         genre:
 *           type: array
 *           minItems: 1
 *           maxItems: 10
 *           items: { type: string, minLength: 1, maxLength: 50 }
 *         director: { type: string, minLength: 1, maxLength: 100 }
 *         cast:
 *           type: array
 *           maxItems: 50
 *           items: { type: string, minLength: 1, maxLength: 100 }
 *         description: { type: string, maxLength: 2000 }
 *     MovieResponse:
 *       type: object
 *       properties:
 *         movie: { $ref: '#/components/schemas/Movie' }
 *     Pagination:
 *       type: object
 *       properties:
 *         page: { type: integer, example: 1 }
 *         limit: { type: integer, example: 10 }
 *         total: { type: integer, example: 42 }
 *         totalPages: { type: integer, example: 5 }
 *     MovieListResponse:
 *       type: object
 *       properties:
 *         movies:
 *           type: array
 *           items: { $ref: '#/components/schemas/Movie' }
 *         pagination: { $ref: '#/components/schemas/Pagination' }
 *   parameters:
 *     MovieId:
 *       in: path
 *       name: id
 *       required: true
 *       description: Movie ObjectId
 *       schema: { type: string, pattern: '^[0-9a-fA-F]{24}$' }
 *   responses:
 *     Forbidden:
 *       description: Authenticated user is not the creator of the resource
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/Error' }
 *     MovieNotFound:
 *       description: Movie not found
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/Error' }
 */

/**
 * @openapi
 * /api/movies:
 *   post:
 *     summary: Create a movie
 *     description: The authenticated user becomes the movie's creator (`createdBy`).
 *     tags: [Movies]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/MovieInput' }
 *     responses:
 *       201:
 *         description: Movie created
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/MovieResponse' }
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *   get:
 *     summary: List movies (filter, search, paginate)
 *     description: Results are sorted newest first.
 *     tags: [Movies]
 *     parameters:
 *       - in: query
 *         name: genre
 *         description: Case-insensitive exact match against any of the movie's genres
 *         schema: { type: string, example: Drama }
 *       - in: query
 *         name: year
 *         description: Release year
 *         schema: { type: integer, example: 2010 }
 *       - in: query
 *         name: search
 *         description: Case-insensitive substring match on title, director or any cast member
 *         schema: { type: string, example: nolan }
 *       - in: query
 *         name: page
 *         schema: { type: integer, minimum: 1, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, minimum: 1, maximum: 100, default: 10 }
 *     responses:
 *       200:
 *         description: A page of movies
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/MovieListResponse' }
 *       400: { $ref: '#/components/responses/ValidationError' }
 */
router.post('/', verifyAccessToken, validate({ body: createMovieSchema }), movieController.create);
router.get('/', validate({ query: listMoviesQuerySchema }), movieController.list);

/**
 * @openapi
 * /api/movies/by-title/{title}:
 *   get:
 *     summary: Get movies by exact title
 *     description: >
 *       Public. Case-insensitive exact match on the title (surrounding spaces ignored);
 *       use `GET /api/movies?search=` for partial matches. Titles aren't unique (e.g. remakes),
 *       so all matching movies are returned, newest release first. URL-encode the title
 *       (e.g. `Face%2FOff`).
 *     tags: [Movies]
 *     parameters:
 *       - in: path
 *         name: title
 *         required: true
 *         description: The movie title (URL-encoded)
 *         schema: { type: string, minLength: 1, maxLength: 200, example: Inception }
 *     responses:
 *       200:
 *         description: The matching movies (at least one)
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 movies:
 *                   type: array
 *                   items: { $ref: '#/components/schemas/Movie' }
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       404:
 *         description: No movie has this title
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/Error' }
 */
// Two path segments, so it can never collide with `/:id`.
router.get('/by-title/:title', validate({ params: movieTitleParamsSchema }), movieController.getByTitle);

/**
 * @openapi
 * /api/movies/{id}:
 *   get:
 *     summary: Get a movie by id
 *     tags: [Movies]
 *     parameters:
 *       - $ref: '#/components/parameters/MovieId'
 *     responses:
 *       200:
 *         description: The movie
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/MovieResponse' }
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       404: { $ref: '#/components/responses/MovieNotFound' }
 *   put:
 *     summary: Update a movie (creator only)
 *     tags: [Movies]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - $ref: '#/components/parameters/MovieId'
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/MovieUpdateInput' }
 *     responses:
 *       200:
 *         description: The updated movie
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/MovieResponse' }
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/MovieNotFound' }
 *   delete:
 *     summary: Delete a movie (creator only)
 *     tags: [Movies]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - $ref: '#/components/parameters/MovieId'
 *     responses:
 *       204:
 *         description: Movie deleted
 *       400: { $ref: '#/components/responses/ValidationError' }
 *       401: { $ref: '#/components/responses/Unauthorized' }
 *       403: { $ref: '#/components/responses/Forbidden' }
 *       404: { $ref: '#/components/responses/MovieNotFound' }
 */
router.get('/:id', validate({ params: movieIdParamsSchema }), movieController.getById);
router.put(
  '/:id',
  verifyAccessToken,
  validate({ params: movieIdParamsSchema, body: updateMovieSchema }),
  movieController.update,
);
router.delete('/:id', verifyAccessToken, validate({ params: movieIdParamsSchema }), movieController.remove);

export default router;
