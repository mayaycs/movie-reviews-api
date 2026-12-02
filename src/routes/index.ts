import { Router } from 'express';
import authRoutes from './auth.routes';
import movieRoutes from './movie.routes';

/**
 * Root API router. Feature routers (auth, movies, reviews) get mounted here.
 */
const router = Router();

router.use('/auth', authRoutes);
router.use('/movies', movieRoutes);

export default router;
