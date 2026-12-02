import type { QueryFilter } from 'mongoose';
import { Movie, type IMovie, type MovieDocument } from '../models/movie.model';
import type { CreateMovieInput, ListMoviesQuery, UpdateMovieInput } from '../schemas/movie.schema';
import { AppError } from '../utils/AppError';

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface MovieList {
  movies: MovieDocument[];
  pagination: Pagination;
}

/** Escapes user input so it is matched literally inside a RegExp. */
function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function createMovie(data: CreateMovieInput, userId: string): Promise<MovieDocument> {
  return Movie.create({ ...data, createdBy: userId });
}

export async function listMovies({ genre, year, search, page, limit }: ListMoviesQuery): Promise<MovieList> {
  const filter: QueryFilter<IMovie> = {};
  if (genre) {
    filter.genre = { $regex: `^${escapeRegex(genre)}$`, $options: 'i' };
  }
  if (year !== undefined) {
    filter.releaseYear = year;
  }
  if (search) {
    const pattern = { $regex: escapeRegex(search), $options: 'i' };
    filter.$or = [{ title: pattern }, { director: pattern }];
  }

  const [movies, total] = await Promise.all([
    Movie.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Movie.countDocuments(filter),
  ]);

  return { movies, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

export async function getMovieById(id: string): Promise<MovieDocument> {
  const movie = await Movie.findById(id);
  if (!movie) {
    throw AppError.notFound('Movie not found');
  }
  return movie;
}

/** Loads the movie and verifies `userId` created it (404 if missing, 403 if not the creator). */
async function getOwnedMovie(id: string, userId: string): Promise<MovieDocument> {
  const movie = await getMovieById(id);
  if (!movie.createdBy.equals(userId)) {
    throw AppError.forbidden('Only the creator of this movie can modify it');
  }
  return movie;
}

export async function updateMovie(id: string, userId: string, data: UpdateMovieInput): Promise<MovieDocument> {
  const movie = await getOwnedMovie(id, userId);
  movie.set(data);
  return movie.save();
}

export async function deleteMovie(id: string, userId: string): Promise<void> {
  const movie = await getOwnedMovie(id, userId);
  // TODO(reviews module): cascade-delete the movie's reviews here,
  // e.g. `await Review.deleteMany({ movieId: movie._id })`.
  await movie.deleteOne();
}
