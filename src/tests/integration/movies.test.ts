import { Types } from 'mongoose';
import request from 'supertest';
import { createApp } from '../../app';
import { Movie } from '../../models/movie.model';

const app = createApp();

const inception = {
  title: 'Inception',
  releaseYear: 2010,
  genre: ['Sci-Fi', 'Thriller'],
  director: 'Christopher Nolan',
  cast: ['Leonardo DiCaprio', 'Joseph Gordon-Levitt', 'Elliot Page'],
  description: 'A thief steals secrets through dreams.',
};

interface TestUser {
  userId: string;
  token: string;
}

async function registerUser(email = 'eliav@example.com'): Promise<TestUser> {
  const res = await request(app).post('/api/auth/register').send({ email, password: 'secret123' });
  expect(res.status).toBe(201);
  return { userId: res.body.user._id, token: res.body.accessToken };
}

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

async function createMovie(token: string, body: object = inception): Promise<{ _id: string } & Record<string, unknown>> {
  const res = await request(app).post('/api/movies').set(auth(token)).send(body);
  expect(res.status).toBe(201);
  return res.body.movie;
}

const missingId = new Types.ObjectId().toString();

describe('POST /api/movies', () => {
  it('201: creates a movie owned by the caller with default rating stats', async () => {
    const { userId, token } = await registerUser();
    const res = await request(app).post('/api/movies').set(auth(token)).send(inception);

    expect(res.status).toBe(201);
    expect(res.body.movie).toMatchObject({
      ...inception,
      _id: expect.any(String),
      createdBy: userId,
      averageRating: 0,
      reviewsCount: 0,
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
    expect(await Movie.countDocuments()).toBe(1);
  });

  it('trims strings and dedupes genres and cast (case-insensitive)', async () => {
    const { token } = await registerUser();
    const res = await request(app)
      .post('/api/movies')
      .set(auth(token))
      .send({
        title: '  Heat ',
        releaseYear: 1995,
        genre: ['Crime', 'crime', ' Drama '],
        director: ' Michael Mann ',
        cast: [' Al Pacino ', 'Robert De Niro', 'al pacino'],
        description: '  A heist thriller.  ',
      });

    expect(res.status).toBe(201);
    expect(res.body.movie).toMatchObject({
      title: 'Heat',
      genre: ['Crime', 'Drama'],
      director: 'Michael Mann',
      cast: ['Al Pacino', 'Robert De Niro'],
      description: 'A heist thriller.',
    });
  });

  it('allows omitting cast (defaults to []) and description', async () => {
    const { token } = await registerUser();
    const { cast: _cast, description: _description, ...minimal } = inception;
    const res = await request(app).post('/api/movies').set(auth(token)).send(minimal);

    expect(res.status).toBe(201);
    expect(res.body.movie.cast).toEqual([]);
    expect(res.body.movie).not.toHaveProperty('description');
  });

  it('ignores client-supplied createdBy / averageRating / reviewsCount', async () => {
    const { userId, token } = await registerUser();
    const res = await request(app)
      .post('/api/movies')
      .set(auth(token))
      .send({ ...inception, createdBy: missingId, averageRating: 5, reviewsCount: 99 });

    expect(res.status).toBe(201);
    expect(res.body.movie).toMatchObject({ createdBy: userId, averageRating: 0, reviewsCount: 0 });
  });

  it('401: rejects a request without a token', async () => {
    const res = await request(app).post('/api/movies').send(inception);
    expect(res.status).toBe(401);
    expect(await Movie.countDocuments()).toBe(0);
  });

  it('401: rejects an invalid token', async () => {
    const res = await request(app).post('/api/movies').set(auth('not-a-jwt')).send(inception);
    expect(res.status).toBe(401);
  });

  it.each([
    ['empty body', {}],
    ['missing title', { ...inception, title: undefined }],
    ['blank title', { ...inception, title: '   ' }],
    ['missing director', { ...inception, director: undefined }],
    ['releaseYear as string', { ...inception, releaseYear: '2010' }],
    ['non-integer releaseYear', { ...inception, releaseYear: 2010.5 }],
    ['releaseYear too early', { ...inception, releaseYear: 1800 }],
    ['releaseYear too far in the future', { ...inception, releaseYear: 3000 }],
    ['genre as a string', { ...inception, genre: 'Drama' }],
    ['empty genre list', { ...inception, genre: [] }],
    ['blank genre entry', { ...inception, genre: ['Drama', ' '] }],
    ['description too long', { ...inception, description: 'x'.repeat(2001) }],
    ['description not a string', { ...inception, description: 42 }],
    ['cast as a string', { ...inception, cast: 'Leonardo DiCaprio' }],
    ['blank cast entry', { ...inception, cast: ['Leonardo DiCaprio', '  '] }],
    ['cast entry too long', { ...inception, cast: ['x'.repeat(101)] }],
    ['too many cast members', { ...inception, cast: Array.from({ length: 51 }, (_, i) => `Actor ${i}`) }],
  ])('400: rejects %s', async (_label, body) => {
    const { token } = await registerUser();
    const res = await request(app).post('/api/movies').set(auth(token)).send(body);

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Validation failed');
    expect(res.body.details).toEqual(expect.arrayContaining([expect.objectContaining({ path: expect.any(String) })]));
    expect(await Movie.countDocuments()).toBe(0);
  });
});

describe('GET /api/movies', () => {
  const catalog = [
    { title: 'Inception', releaseYear: 2010, genre: ['Sci-Fi', 'Thriller'], director: 'Christopher Nolan', cast: ['Leonardo DiCaprio'] },
    { title: 'Interstellar', releaseYear: 2014, genre: ['Sci-Fi', 'Drama'], director: 'Christopher Nolan', cast: ['Matthew McConaughey'] },
    { title: 'The Social Network', releaseYear: 2010, genre: ['Drama'], director: 'David Fincher', cast: ['Jesse Eisenberg'] },
    { title: 'Se7en', releaseYear: 1995, genre: ['Crime', 'Thriller'], director: 'David Fincher', cast: ['Brad Pitt', 'Morgan Freeman'] },
    { title: 'Heat', releaseYear: 1995, genre: ['Crime', 'Drama'], director: 'Michael Mann', cast: ['Al Pacino', 'Robert De Niro'] },
  ];

  beforeEach(async () => {
    const { token } = await registerUser();
    // Sequential so createdAt ordering is deterministic.
    for (const movie of catalog) {
      await createMovie(token, movie);
    }
  });

  const titlesOf = (res: request.Response): string[] => res.body.movies.map((m: { title: string }) => m.title);

  it('200: is public and returns movies newest first with pagination metadata', async () => {
    const res = await request(app).get('/api/movies');

    expect(res.status).toBe(200);
    expect(titlesOf(res)).toEqual(catalog.map((m) => m.title).reverse());
    expect(res.body.pagination).toEqual({ page: 1, limit: 10, total: 5, totalPages: 1 });
  });

  it('200: returns an empty page when nothing matches', async () => {
    const res = await request(app).get('/api/movies').query({ search: 'no such movie' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ movies: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 0 } });
  });

  it('filters by genre (case-insensitive exact match)', async () => {
    const res = await request(app).get('/api/movies').query({ genre: 'sci-fi' });
    expect(res.status).toBe(200);
    expect(titlesOf(res).sort()).toEqual(['Inception', 'Interstellar']);

    const partial = await request(app).get('/api/movies').query({ genre: 'Sci' });
    expect(partial.body.movies).toHaveLength(0);
  });

  it('filters by release year', async () => {
    const res = await request(app).get('/api/movies').query({ year: 1995 });
    expect(res.status).toBe(200);
    expect(titlesOf(res).sort()).toEqual(['Heat', 'Se7en']);
  });

  it('searches title (case-insensitive substring)', async () => {
    const res = await request(app).get('/api/movies').query({ search: 'INTER' });
    expect(titlesOf(res)).toEqual(['Interstellar']);
  });

  it('searches director (case-insensitive substring)', async () => {
    const res = await request(app).get('/api/movies').query({ search: 'fincher' });
    expect(titlesOf(res).sort()).toEqual(['Se7en', 'The Social Network']);
  });

  it('searches cast members (case-insensitive substring)', async () => {
    const res = await request(app).get('/api/movies').query({ search: 'de niro' });
    expect(res.status).toBe(200);
    expect(titlesOf(res)).toEqual(['Heat']);

    const partial = await request(app).get('/api/movies').query({ search: 'freem' });
    expect(titlesOf(partial)).toEqual(['Se7en']);
  });

  it('treats regex characters in search literally', async () => {
    const res = await request(app).get('/api/movies').query({ search: '.*' });
    expect(res.status).toBe(200);
    expect(res.body.movies).toHaveLength(0);
  });

  it('combines filters', async () => {
    const res = await request(app).get('/api/movies').query({ genre: 'drama', year: 2010, search: 'social' });
    expect(titlesOf(res)).toEqual(['The Social Network']);
    expect(res.body.pagination.total).toBe(1);
  });

  it('paginates with page & limit', async () => {
    const page1 = await request(app).get('/api/movies').query({ page: 1, limit: 2 });
    const page3 = await request(app).get('/api/movies').query({ page: 3, limit: 2 });

    expect(titlesOf(page1)).toEqual(['Heat', 'Se7en']);
    expect(page1.body.pagination).toEqual({ page: 1, limit: 2, total: 5, totalPages: 3 });
    expect(titlesOf(page3)).toEqual(['Inception']);
    expect(page3.body.pagination).toEqual({ page: 3, limit: 2, total: 5, totalPages: 3 });
  });

  it('returns an empty list for a page past the end', async () => {
    const res = await request(app).get('/api/movies').query({ page: 10, limit: 2 });
    expect(res.status).toBe(200);
    expect(res.body.movies).toEqual([]);
    expect(res.body.pagination.total).toBe(5);
  });

  it.each([
    ['page=0', { page: 0 }],
    ['page=abc', { page: 'abc' }],
    ['limit=0', { limit: 0 }],
    ['limit above max', { limit: 101 }],
    ['non-integer limit', { limit: 2.5 }],
    ['year=abc', { year: 'abc' }],
    ['year out of range', { year: 1500 }],
    ['empty search', { search: '' }],
    ['repeated genre param', 'genre=Drama&genre=Crime'],
  ])('400: rejects invalid query (%s)', async (_label, query) => {
    const res = await request(app).get('/api/movies').query(query);
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Validation failed');
  });
});

describe('GET /api/movies/by-title/:title', () => {
  const byTitle = (title: string) => request(app).get(`/api/movies/by-title/${encodeURIComponent(title)}`);
  const titlesAndYears = (res: request.Response) =>
    res.body.movies.map((m: { title: string; releaseYear: number }) => `${m.title} (${m.releaseYear})`);

  beforeEach(async () => {
    const { token } = await registerUser();
    await createMovie(token, { ...inception, title: 'Dune', releaseYear: 1984, director: 'David Lynch' });
    await createMovie(token, { ...inception, title: 'Dune', releaseYear: 2021, director: 'Denis Villeneuve' });
    await createMovie(token, { ...inception, title: 'Dune: Part Two', releaseYear: 2024, director: 'Denis Villeneuve' });
    await createMovie(token, inception);
  });

  it('200: is public and returns the exactly matching movie with full details', async () => {
    const res = await byTitle('Inception');
    expect(res.status).toBe(200);
    expect(res.body.movies).toHaveLength(1);
    expect(res.body.movies[0]).toMatchObject({ ...inception, averageRating: 0, reviewsCount: 0 });
  });

  it('matches case-insensitively and ignores surrounding spaces', async () => {
    const res = await byTitle('  inCEPtion ');
    expect(res.status).toBe(200);
    expect(titlesAndYears(res)).toEqual(['Inception (2010)']);
  });

  it('returns every movie with that exact title (e.g. remakes), newest release first', async () => {
    const res = await byTitle('dune');
    expect(res.status).toBe(200);
    // Exact match only: "Dune: Part Two" is not included.
    expect(titlesAndYears(res)).toEqual(['Dune (2021)', 'Dune (1984)']);
  });

  it('404: no movie with that exact title (partial titles do not match)', async () => {
    for (const title of ['Incep', 'Inception 2', 'Nonexistent']) {
      const res = await byTitle(title);
      expect(res.status).toBe(404);
      expect(res.body.message).toBe(`No movie found with title "${title}"`);
    }
  });

  it('treats regex characters in the title literally', async () => {
    expect((await byTitle('.*')).status).toBe(404);
    expect((await byTitle('Dune|Inception')).status).toBe(404);
  });

  it('handles titles containing slashes and special characters', async () => {
    const { token } = await registerUser('slash@example.com');
    await createMovie(token, { ...inception, title: 'Face/Off', releaseYear: 1997 });
    await createMovie(token, { ...inception, title: 'What? (Part 1) #2', releaseYear: 2001 });
    expect(titlesAndYears(await byTitle('Face/Off'))).toEqual(['Face/Off (1997)']);
    expect(titlesAndYears(await byTitle('What? (Part 1) #2'))).toEqual(['What? (Part 1) #2 (2001)']);
  });

  it('works for a movie titled "Reviews" (not confused with the reviews route)', async () => {
    const { token } = await registerUser('reviews@example.com');
    await createMovie(token, { ...inception, title: 'Reviews', releaseYear: 2015 });
    const res = await byTitle('Reviews');
    expect(res.status).toBe(200);
    expect(titlesAndYears(res)).toEqual(['Reviews (2015)']);
  });

  it.each([
    ['blank title', '   '],
    ['title too long', 'x'.repeat(201)],
  ])('400: %s', async (_label, title) => {
    const res = await byTitle(title);
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Validation failed');
  });
});

describe('GET /api/movies/:id', () => {
  it('200: is public and returns the movie', async () => {
    const { token } = await registerUser();
    const created = await createMovie(token);

    const res = await request(app).get(`/api/movies/${created._id}`);
    expect(res.status).toBe(200);
    expect(res.body.movie).toMatchObject({ _id: created._id, ...inception });
  });

  it('404: unknown id', async () => {
    const res = await request(app).get(`/api/movies/${missingId}`);
    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Movie not found');
  });

  it('400: malformed ObjectId', async () => {
    const res = await request(app).get('/api/movies/not-an-id');
    expect(res.status).toBe(400);
    expect(res.body.details).toEqual([{ path: 'id', message: 'Invalid ObjectId' }]);
  });
});

describe('PUT /api/movies/:id', () => {
  let owner: TestUser;
  let other: TestUser;
  let movieId: string;

  beforeEach(async () => {
    owner = await registerUser('owner@example.com');
    other = await registerUser('other@example.com');
    movieId = (await createMovie(owner.token))._id;
  });

  const put = (id: string, body: object, token?: string) => {
    const req = request(app).put(`/api/movies/${id}`).send(body);
    return token ? req.set(auth(token)) : req;
  };

  it('200: creator can partially update the movie', async () => {
    const res = await put(movieId, { title: 'Inception (Director’s Cut)', genre: ['Action'] }, owner.token);

    expect(res.status).toBe(200);
    expect(res.body.movie).toMatchObject({
      _id: movieId,
      title: 'Inception (Director’s Cut)',
      genre: ['Action'],
      releaseYear: inception.releaseYear,
      director: inception.director,
      createdBy: owner.userId,
    });
    const stored = await Movie.findById(movieId);
    expect(stored?.title).toBe('Inception (Director’s Cut)');
  });

  it('keeps cast and description when they are not part of the update', async () => {
    const res = await put(movieId, { title: 'Renamed' }, owner.token);
    expect(res.status).toBe(200);
    expect(res.body.movie).toMatchObject({ cast: inception.cast, description: inception.description });
  });

  it('200: updates cast and description', async () => {
    const res = await put(movieId, { cast: ['Tom Hardy'], description: 'New description' }, owner.token);
    expect(res.status).toBe(200);
    expect(res.body.movie).toMatchObject({ cast: ['Tom Hardy'], description: 'New description' });
  });

  it('200: cast can be cleared with an empty list', async () => {
    const res = await put(movieId, { cast: [] }, owner.token);
    expect(res.status).toBe(200);
    expect(res.body.movie.cast).toEqual([]);
  });

  it('cannot change createdBy or rating stats', async () => {
    const res = await put(
      movieId,
      { title: 'Renamed', createdBy: other.userId, averageRating: 5, reviewsCount: 10 },
      owner.token,
    );
    expect(res.status).toBe(200);
    expect(res.body.movie).toMatchObject({ createdBy: owner.userId, averageRating: 0, reviewsCount: 0 });
  });

  it('403: another user cannot update the movie', async () => {
    const res = await put(movieId, { title: 'Hijacked' }, other.token);
    expect(res.status).toBe(403);
    expect((await Movie.findById(movieId))?.title).toBe(inception.title);
  });

  it('401: no token', async () => {
    const res = await put(movieId, { title: 'Hijacked' });
    expect(res.status).toBe(401);
  });

  it('404: unknown id', async () => {
    const res = await put(missingId, { title: 'Ghost' }, owner.token);
    expect(res.status).toBe(404);
  });

  it('400: malformed ObjectId', async () => {
    const res = await put('123', { title: 'X' }, owner.token);
    expect(res.status).toBe(400);
  });

  it.each([
    ['empty body', {}],
    ['only unknown fields', { foo: 'bar' }],
    ['blank title', { title: '' }],
    ['empty genre list', { genre: [] }],
    ['invalid releaseYear', { releaseYear: 'soon' }],
    ['blank cast entry', { cast: [''] }],
    ['description too long', { description: 'x'.repeat(2001) }],
  ])('400: rejects %s', async (_label, body) => {
    const res = await put(movieId, body, owner.token);
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Validation failed');
  });
});

describe('DELETE /api/movies/:id', () => {
  let owner: TestUser;
  let other: TestUser;
  let movieId: string;

  beforeEach(async () => {
    owner = await registerUser('owner@example.com');
    other = await registerUser('other@example.com');
    movieId = (await createMovie(owner.token))._id;
  });

  const del = (id: string, token?: string) => {
    const req = request(app).delete(`/api/movies/${id}`);
    return token ? req.set(auth(token)) : req;
  };

  it('204: creator can delete the movie', async () => {
    const res = await del(movieId, owner.token);
    expect(res.status).toBe(204);
    expect(res.body).toEqual({});
    expect(await Movie.findById(movieId)).toBeNull();

    const after = await request(app).get(`/api/movies/${movieId}`);
    expect(after.status).toBe(404);
  });

  it('403: another user cannot delete the movie', async () => {
    const res = await del(movieId, other.token);
    expect(res.status).toBe(403);
    expect(await Movie.findById(movieId)).not.toBeNull();
  });

  it('401: no token', async () => {
    const res = await del(movieId);
    expect(res.status).toBe(401);
    expect(await Movie.findById(movieId)).not.toBeNull();
  });

  it('404: unknown id', async () => {
    const res = await del(missingId, owner.token);
    expect(res.status).toBe(404);
  });

  it('404: deleting twice', async () => {
    await del(movieId, owner.token);
    const res = await del(movieId, owner.token);
    expect(res.status).toBe(404);
  });

  it('400: malformed ObjectId', async () => {
    const res = await del('not-an-id', owner.token);
    expect(res.status).toBe(400);
  });
});

describe('Swagger docs', () => {
  it('documents all movie endpoints', async () => {
    const res = await request(app).get('/api-docs.json');
    expect(res.status).toBe(200);
    expect(Object.keys(res.body.paths['/api/movies'])).toEqual(expect.arrayContaining(['get', 'post']));
    expect(Object.keys(res.body.paths['/api/movies/{id}'])).toEqual(expect.arrayContaining(['get', 'put', 'delete']));
    expect(Object.keys(res.body.paths['/api/movies/by-title/{title}'])).toEqual(['get']);
    expect(res.body.paths['/api/movies/by-title/{title}'].get.security).toBeUndefined();
    expect(res.body.paths['/api/movies'].post.security).toEqual([{ bearerAuth: [] }]);
  });

  it('documents every movie data field, including cast and description', async () => {
    const res = await request(app).get('/api-docs.json');
    const { Movie: movie, MovieInput: input, MovieUpdateInput: update } = res.body.components.schemas;
    const fields = ['title', 'releaseYear', 'genre', 'director', 'cast', 'description'];
    for (const schema of [movie, input, update]) {
      expect(Object.keys(schema.properties)).toEqual(expect.arrayContaining(fields));
      expect(schema.properties).not.toHaveProperty('synopsis');
    }
    expect(movie.properties).toEqual(expect.objectContaining({ averageRating: expect.any(Object), reviewsCount: expect.any(Object) }));
  });
});
