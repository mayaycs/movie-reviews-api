import { Types } from 'mongoose';
import { Movie } from '../../models/movie.model';
import { Review } from '../../models/review.model';
import { listMoviesQuerySchema, type CreateMovieInput } from '../../schemas/movie.schema';
import * as movieService from '../../services/movie.service';
import { AppError } from '../../utils/AppError';

const ownerId = new Types.ObjectId().toString();
const otherId = new Types.ObjectId().toString();

const movieData: CreateMovieInput = {
  title: 'Inception',
  releaseYear: 2010,
  genre: ['Sci-Fi'],
  director: 'Christopher Nolan',
};

const defaultQuery = listMoviesQuerySchema.parse({});

async function expectAppError(promise: Promise<unknown>, statusCode: number): Promise<void> {
  await expect(promise).rejects.toBeInstanceOf(AppError);
  await expect(promise).rejects.toMatchObject({ statusCode });
}

describe('movie.service', () => {
  describe('createMovie', () => {
    it('sets createdBy and default rating stats', async () => {
      const movie = await movieService.createMovie(movieData, ownerId);
      expect(movie.createdBy.toString()).toBe(ownerId);
      expect(movie.averageRating).toBe(0);
      expect(movie.reviewsCount).toBe(0);
    });
  });

  describe('listMovies', () => {
    it('computes pagination metadata', async () => {
      for (let i = 0; i < 3; i++) {
        await movieService.createMovie({ ...movieData, title: `Movie ${i}` }, ownerId);
      }
      const { movies, pagination } = await movieService.listMovies({ ...defaultQuery, limit: 2, page: 2 });
      expect(movies.map((m) => m.title)).toEqual(['Movie 0']);
      expect(pagination).toEqual({ page: 2, limit: 2, total: 3, totalPages: 2 });
    });

    it('search matches title, director or any cast member', async () => {
      await movieService.createMovie({ ...movieData, title: 'Heat', director: 'Michael Mann', cast: ['Al Pacino'] }, ownerId);
      await movieService.createMovie({ ...movieData, title: 'Collateral', director: 'Michael Mann', cast: ['Tom Cruise'] }, ownerId);
      const titles = async (search: string) =>
        (await movieService.listMovies({ ...defaultQuery, search })).movies.map((m) => m.title).sort();
      expect(await titles('pacino')).toEqual(['Heat']);
      expect(await titles('mann')).toEqual(['Collateral', 'Heat']);
      expect(await titles('collat')).toEqual(['Collateral']);
    });

    it('escapes regex metacharacters in genre and search', async () => {
      await movieService.createMovie({ ...movieData, title: 'What? (2020)', genre: ['C++'] }, ownerId);
      expect((await movieService.listMovies({ ...defaultQuery, search: '? (2020)' })).movies).toHaveLength(1);
      expect((await movieService.listMovies({ ...defaultQuery, genre: 'c++' })).movies).toHaveLength(1);
      expect((await movieService.listMovies({ ...defaultQuery, genre: 'c+' })).movies).toHaveLength(0);
    });
  });

  describe('getMovieById', () => {
    it('throws 404 when the movie does not exist', async () => {
      await expectAppError(movieService.getMovieById(new Types.ObjectId().toString()), 404);
    });
  });

  describe('updateMovie', () => {
    it('updates only the given fields for the creator', async () => {
      const movie = await movieService.createMovie(movieData, ownerId);
      const updated = await movieService.updateMovie(movie.id, ownerId, { releaseYear: 2011 });
      expect(updated.releaseYear).toBe(2011);
      expect(updated.title).toBe(movieData.title);
    });

    it('throws 403 for a non-creator', async () => {
      const movie = await movieService.createMovie(movieData, ownerId);
      await expectAppError(movieService.updateMovie(movie.id, otherId, { title: 'X' }), 403);
    });

    it('throws 404 for an unknown movie', async () => {
      await expectAppError(movieService.updateMovie(new Types.ObjectId().toString(), ownerId, { title: 'X' }), 404);
    });
  });

  describe('deleteMovie', () => {
    it('deletes the movie for the creator', async () => {
      const movie = await movieService.createMovie(movieData, ownerId);
      await movieService.deleteMovie(movie.id, ownerId);
      expect(await Movie.findById(movie.id)).toBeNull();
    });

    it("cascade-deletes the movie's reviews only", async () => {
      const movie = await movieService.createMovie(movieData, ownerId);
      const other = await movieService.createMovie(movieData, ownerId);
      await Review.create([
        { movieId: movie._id, userId: ownerId, rating: 4, comment: 'a' },
        { movieId: movie._id, userId: otherId, rating: 2, comment: 'b' },
        { movieId: other._id, userId: otherId, rating: 5, comment: 'c' },
      ]);
      await movieService.deleteMovie(movie.id, ownerId);
      expect(await Review.countDocuments({ movieId: movie._id })).toBe(0);
      expect(await Review.countDocuments({ movieId: other._id })).toBe(1);
    });

    it('throws 403 for a non-creator and keeps the movie', async () => {
      const movie = await movieService.createMovie(movieData, ownerId);
      await expectAppError(movieService.deleteMovie(movie.id, otherId), 403);
      expect(await Movie.findById(movie.id)).not.toBeNull();
    });

    it('throws 404 for an unknown movie', async () => {
      await expectAppError(movieService.deleteMovie(new Types.ObjectId().toString(), ownerId), 404);
    });
  });
});
