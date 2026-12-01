import { Router } from 'express';
import authRoutes from './auth.routes';

/**
 * Root API router. Feature routers (auth, movies, reviews) get mounted here.
 */
const router = Router();

router.use('/auth', authRoutes);

export default router;
