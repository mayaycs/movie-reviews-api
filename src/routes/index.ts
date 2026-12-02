import { Router } from 'express';
import authRoutes from './auth.routes';
import movieRoutes from './movie.routes';
import { movieReviewsRouter, reviewsRouter } from './review.routes';

/**
 * Root API router. Feature routers (auth, movies, reviews) get mounted here.
 */
const router = Router();

router.use('/auth', authRoutes);
// Mounted before /movies so the nested path is matched by the reviews router.
router.use('/movies/:movieId/reviews', movieReviewsRouter);
router.use('/movies', movieRoutes);
router.use('/reviews', reviewsRouter);

export default router;
