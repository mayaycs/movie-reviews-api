import { Router } from 'express';
import authRoutes from './auth.routes';
import movieRoutes from './movie.routes';
import { movieReviewsRouter, reviewsRouter } from './review.routes';

/**
 * Root API router. Feature routers (auth, movies, reviews) get mounted here.
 */
const router = Router();

router.use('/auth', authRoutes);
// Movies first: `/movies/by-title/reviews` (a movie titled "Reviews") must reach
// the movies router rather than be read as `/movies/:movieId/reviews`. No movie
// route has the shape `/:id/reviews`, so nested review routes still fall through.
router.use('/movies', movieRoutes);
router.use('/movies/:movieId/reviews', movieReviewsRouter);
router.use('/reviews', reviewsRouter);

export default router;
