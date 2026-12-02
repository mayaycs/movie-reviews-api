import type { Request, Response } from 'express';
import type {
  CreateMovieInput,
  ListMoviesQuery,
  MovieIdParams,
  MovieTitleParams,
  UpdateMovieInput,
} from '../schemas/movie.schema';
import * as movieService from '../services/movie.service';
import { requireUserId } from '../utils/requireUserId';

// Params / body / query are already validated & normalized by the Zod `validate` middleware.
type MovieRequest<P = Record<string, string>, B = unknown> = Request<P, unknown, B>;

export async function create(req: MovieRequest<Record<string, string>, CreateMovieInput>, res: Response): Promise<void> {
  const movie = await movieService.createMovie(req.body, requireUserId(req));
  res.status(201).json({ movie });
}

export async function list(req: Request, res: Response): Promise<void> {
  // Express types req.query as ParsedQs; `validate` has replaced it with the parsed Zod output.
  const result = await movieService.listMovies(req.query as unknown as ListMoviesQuery);
  res.status(200).json(result);
}

export async function getByTitle(req: MovieRequest<MovieTitleParams>, res: Response): Promise<void> {
  const movies = await movieService.getMoviesByTitle(req.params.title);
  res.status(200).json({ movies });
}

export async function getById(req: MovieRequest<MovieIdParams>, res: Response): Promise<void> {
  const movie = await movieService.getMovieById(req.params.id);
  res.status(200).json({ movie });
}

export async function update(req: MovieRequest<MovieIdParams, UpdateMovieInput>, res: Response): Promise<void> {
  const movie = await movieService.updateMovie(req.params.id, requireUserId(req), req.body);
  res.status(200).json({ movie });
}

export async function remove(req: MovieRequest<MovieIdParams>, res: Response): Promise<void> {
  await movieService.deleteMovie(req.params.id, requireUserId(req));
  res.status(204).send();
}
