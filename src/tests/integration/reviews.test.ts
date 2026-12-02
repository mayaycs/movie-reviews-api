import { Types } from 'mongoose';
import request from 'supertest';
import { createApp } from '../../app';
import { Movie } from '../../models/movie.model';
import { Review } from '../../models/review.model';

const app = createApp();

const inception = {
  title: 'Inception',
  releaseYear: 2010,
  genre: ['Sci-Fi', 'Thriller'],
  director: 'Christopher Nolan',
};

const goodReview = { rating: 4, comment: 'Mind-bending and beautifully shot.' };

interface TestUser {
  userId: string;
  token: string;
  email: string;
}

async function registerUser(email: string): Promise<TestUser> {
  const res = await request(app).post('/api/auth/register').send({ email, password: 'secret123' });
  expect(res.status).toBe(201);
  return { userId: res.body.user._id, token: res.body.accessToken, email };
}

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

async function createMovie(token: string): Promise<string> {
  const res = await request(app).post('/api/movies').set(auth(token)).send(inception);
  expect(res.status).toBe(201);
  return res.body.movie._id;
}

const postReview = (movieId: string, body: object, token?: string) => {
  const req = request(app).post(`/api/movies/${movieId}/reviews`).send(body);
  return token ? req.set(auth(token)) : req;
};

async function createReview(movieId: string, token: string, body: object = goodReview): Promise<string> {
  const res = await postReview(movieId, body, token);
  expect(res.status).toBe(201);
  return res.body.review._id;
}

async function movieStats(movieId: string): Promise<{ averageRating: number; reviewsCount: number }> {
  const res = await request(app).get(`/api/movies/${movieId}`);
  expect(res.status).toBe(200);
  return { averageRating: res.body.movie.averageRating, reviewsCount: res.body.movie.reviewsCount };
}

const missingId = new Types.ObjectId().toString();

let alice: TestUser;
let bob: TestUser;
let carol: TestUser;
let movieId: string;

beforeEach(async () => {
  alice = await registerUser('alice@example.com');
  bob = await registerUser('bob@example.com');
  carol = await registerUser('carol@example.com');
  movieId = await createMovie(alice.token);
});

describe('POST /api/movies/:movieId/reviews', () => {
  it('201: creates a review authored by the caller', async () => {
    const res = await postReview(movieId, goodReview, bob.token);

    expect(res.status).toBe(201);
    expect(res.body.review).toMatchObject({
      _id: expect.any(String),
      movieId,
      userId: bob.userId,
      ...goodReview,
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
    expect(await Review.countDocuments()).toBe(1);
  });

  it('trims the comment and ignores client-supplied movieId / userId', async () => {
    const res = await postReview(
      movieId,
      { rating: 5, comment: '  Great  ', movieId: missingId, userId: carol.userId },
      bob.token,
    );
    expect(res.status).toBe(201);
    expect(res.body.review).toMatchObject({ movieId, userId: bob.userId, comment: 'Great' });
  });

  it('lets the movie creator review their own movie', async () => {
    await createReview(movieId, alice.token);
    expect(await movieStats(movieId)).toEqual({ averageRating: 4, reviewsCount: 1 });
  });

  it('409: the same user cannot review a movie twice', async () => {
    await createReview(movieId, bob.token);
    const res = await postReview(movieId, { rating: 1, comment: 'Changed my mind' }, bob.token);

    expect(res.status).toBe(409);
    expect(res.body.message).toBe('You have already reviewed this movie');
    expect(await Review.countDocuments()).toBe(1);
    expect(await movieStats(movieId)).toEqual({ averageRating: 4, reviewsCount: 1 });
  });

  it('allows the same user to review different movies', async () => {
    const otherMovie = await createMovie(alice.token);
    await createReview(movieId, bob.token);
    await createReview(otherMovie, bob.token);
    expect(await Review.countDocuments()).toBe(2);
  });

  it('401: no token', async () => {
    const res = await postReview(movieId, goodReview);
    expect(res.status).toBe(401);
    expect(await Review.countDocuments()).toBe(0);
  });

  it('401: invalid token', async () => {
    const res = await postReview(movieId, goodReview, 'not-a-jwt');
    expect(res.status).toBe(401);
  });

  it('404: movie does not exist', async () => {
    const res = await postReview(missingId, goodReview, bob.token);
    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Movie not found');
    expect(await Review.countDocuments()).toBe(0);
  });

  it('400: malformed movieId', async () => {
    const res = await postReview('not-an-id', goodReview, bob.token);
    expect(res.status).toBe(400);
    expect(res.body.details).toEqual([{ path: 'movieId', message: 'Invalid ObjectId' }]);
  });

  it.each([
    ['empty body', {}],
    ['missing rating', { comment: 'ok' }],
    ['missing comment', { rating: 3 }],
    ['rating 0', { ...goodReview, rating: 0 }],
    ['rating 6', { ...goodReview, rating: 6 }],
    ['non-integer rating', { ...goodReview, rating: 3.5 }],
    ['rating as string', { ...goodReview, rating: '4' }],
    ['blank comment', { ...goodReview, comment: '   ' }],
    ['comment as number', { ...goodReview, comment: 42 }],
    ['comment too long', { ...goodReview, comment: 'x'.repeat(2001) }],
  ])('400: rejects %s', async (_label, body) => {
    const res = await postReview(movieId, body, bob.token);
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Validation failed');
    expect(await Review.countDocuments()).toBe(0);
  });
});

describe('GET /api/movies/:movieId/reviews', () => {
  it('200: is public, newest first, with populated author id/email only', async () => {
    await createReview(movieId, bob.token, { rating: 3, comment: 'first' });
    await createReview(movieId, carol.token, { rating: 5, comment: 'second' });

    const res = await request(app).get(`/api/movies/${movieId}/reviews`);

    expect(res.status).toBe(200);
    expect(res.body.reviews.map((r: { comment: string }) => r.comment)).toEqual(['second', 'first']);
    expect(res.body.reviews[0].userId).toEqual({ _id: carol.userId, email: carol.email });
    expect(res.body.reviews[1].userId).toEqual({ _id: bob.userId, email: bob.email });
    expect(res.body.pagination).toEqual({ page: 1, limit: 10, total: 2, totalPages: 1 });
  });

  it('200: empty list for a movie without reviews', async () => {
    const res = await request(app).get(`/api/movies/${movieId}/reviews`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ reviews: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 0 } });
  });

  it('only returns reviews of the requested movie', async () => {
    const otherMovie = await createMovie(alice.token);
    await createReview(movieId, bob.token);
    await createReview(otherMovie, carol.token);

    const res = await request(app).get(`/api/movies/${movieId}/reviews`);
    expect(res.body.reviews).toHaveLength(1);
    expect(res.body.reviews[0].userId._id).toBe(bob.userId);
  });

  it('paginates with page & limit', async () => {
    await createReview(movieId, alice.token, { rating: 1, comment: 'a' });
    await createReview(movieId, bob.token, { rating: 2, comment: 'b' });
    await createReview(movieId, carol.token, { rating: 3, comment: 'c' });

    const page1 = await request(app).get(`/api/movies/${movieId}/reviews`).query({ page: 1, limit: 2 });
    const page2 = await request(app).get(`/api/movies/${movieId}/reviews`).query({ page: 2, limit: 2 });

    expect(page1.body.reviews.map((r: { comment: string }) => r.comment)).toEqual(['c', 'b']);
    expect(page1.body.pagination).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 });
    expect(page2.body.reviews.map((r: { comment: string }) => r.comment)).toEqual(['a']);
  });

  it('404: movie does not exist', async () => {
    const res = await request(app).get(`/api/movies/${missingId}/reviews`);
    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Movie not found');
  });

  it('400: malformed movieId', async () => {
    const res = await request(app).get('/api/movies/123/reviews');
    expect(res.status).toBe(400);
  });

  it.each([
    ['page=0', { page: 0 }],
    ['page=abc', { page: 'abc' }],
    ['limit=0', { limit: 0 }],
    ['limit above max', { limit: 101 }],
    ['non-integer limit', { limit: 1.5 }],
  ])('400: rejects invalid query (%s)', async (_label, query) => {
    const res = await request(app).get(`/api/movies/${movieId}/reviews`).query(query);
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Validation failed');
  });
});

describe('GET /api/reviews/:id', () => {
  it('200: is public and returns the review with its author id/email', async () => {
    const reviewId = await createReview(movieId, bob.token);
    const res = await request(app).get(`/api/reviews/${reviewId}`);

    expect(res.status).toBe(200);
    expect(res.body.review).toMatchObject({ _id: reviewId, movieId, ...goodReview });
    expect(res.body.review.userId).toEqual({ _id: bob.userId, email: bob.email });
  });

  it('404: unknown review', async () => {
    const res = await request(app).get(`/api/reviews/${missingId}`);
    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Review not found');
  });

  it('404: after the review was deleted', async () => {
    const reviewId = await createReview(movieId, bob.token);
    await request(app).delete(`/api/reviews/${reviewId}`).set(auth(bob.token)).expect(204);
    expect((await request(app).get(`/api/reviews/${reviewId}`)).status).toBe(404);
  });

  it('400: malformed id', async () => {
    const res = await request(app).get('/api/reviews/nope');
    expect(res.status).toBe(400);
  });
});

describe('PUT /api/reviews/:id', () => {
  let reviewId: string;

  beforeEach(async () => {
    reviewId = await createReview(movieId, bob.token);
  });

  const put = (id: string, body: object, token?: string) => {
    const req = request(app).put(`/api/reviews/${id}`).send(body);
    return token ? req.set(auth(token)) : req;
  };

  it('200: author can update rating and comment', async () => {
    const res = await put(reviewId, { rating: 2, comment: ' Meh on rewatch ' }, bob.token);

    expect(res.status).toBe(200);
    expect(res.body.review).toMatchObject({ _id: reviewId, userId: bob.userId, movieId, rating: 2, comment: 'Meh on rewatch' });
  });

  it('200: partial update keeps the other field', async () => {
    const res = await put(reviewId, { comment: 'Only the comment' }, bob.token);
    expect(res.status).toBe(200);
    expect(res.body.review).toMatchObject({ rating: goodReview.rating, comment: 'Only the comment' });
  });

  it('cannot move the review to another movie or user', async () => {
    const otherMovie = await createMovie(alice.token);
    const res = await put(reviewId, { rating: 5, movieId: otherMovie, userId: carol.userId }, bob.token);
    expect(res.status).toBe(200);
    expect(res.body.review).toMatchObject({ movieId, userId: bob.userId });
  });

  it('403: another user (even the movie creator) cannot update it', async () => {
    const res = await put(reviewId, { rating: 1 }, alice.token);
    expect(res.status).toBe(403);
    expect((await Review.findById(reviewId))?.rating).toBe(goodReview.rating);
  });

  it('401: no token', async () => {
    const res = await put(reviewId, { rating: 1 });
    expect(res.status).toBe(401);
  });

  it('404: unknown review', async () => {
    const res = await put(missingId, { rating: 1 }, bob.token);
    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Review not found');
  });

  it('400: malformed id', async () => {
    const res = await put('nope', { rating: 1 }, bob.token);
    expect(res.status).toBe(400);
  });

  it.each([
    ['empty body', {}],
    ['only unknown fields', { foo: 'bar' }],
    ['rating out of range', { rating: 9 }],
    ['non-integer rating', { rating: 4.2 }],
    ['blank comment', { comment: '' }],
  ])('400: rejects %s', async (_label, body) => {
    const res = await put(reviewId, body, bob.token);
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Validation failed');
  });
});

describe('DELETE /api/reviews/:id', () => {
  let reviewId: string;

  beforeEach(async () => {
    reviewId = await createReview(movieId, bob.token);
  });

  const del = (id: string, token?: string) => {
    const req = request(app).delete(`/api/reviews/${id}`);
    return token ? req.set(auth(token)) : req;
  };

  it('204: author can delete the review', async () => {
    const res = await del(reviewId, bob.token);
    expect(res.status).toBe(204);
    expect(res.body).toEqual({});
    expect(await Review.findById(reviewId)).toBeNull();
  });

  it('after deleting, the author may review the movie again', async () => {
    await del(reviewId, bob.token);
    await createReview(movieId, bob.token, { rating: 1, comment: 'Second opinion' });
    expect(await movieStats(movieId)).toEqual({ averageRating: 1, reviewsCount: 1 });
  });

  it('403: another user (even the movie creator) cannot delete it', async () => {
    const res = await del(reviewId, alice.token);
    expect(res.status).toBe(403);
    expect(await Review.findById(reviewId)).not.toBeNull();
  });

  it('401: no token', async () => {
    const res = await del(reviewId);
    expect(res.status).toBe(401);
    expect(await Review.findById(reviewId)).not.toBeNull();
  });

  it('404: unknown review / deleting twice', async () => {
    expect((await del(missingId, bob.token)).status).toBe(404);
    await del(reviewId, bob.token);
    expect((await del(reviewId, bob.token)).status).toBe(404);
  });

  it('400: malformed id', async () => {
    const res = await del('nope', bob.token);
    expect(res.status).toBe(400);
  });
});

describe('Rating synchronization', () => {
  it('updates averageRating & reviewsCount on create, update and delete', async () => {
    expect(await movieStats(movieId)).toEqual({ averageRating: 0, reviewsCount: 0 });

    const bobReview = await createReview(movieId, bob.token, { rating: 4, comment: 'b' });
    expect(await movieStats(movieId)).toEqual({ averageRating: 4, reviewsCount: 1 });

    const carolReview = await createReview(movieId, carol.token, { rating: 5, comment: 'c' });
    expect(await movieStats(movieId)).toEqual({ averageRating: 4.5, reviewsCount: 2 });

    await createReview(movieId, alice.token, { rating: 2, comment: 'a' });
    // (4 + 5 + 2) / 3 = 3.666... -> 3.7
    expect(await movieStats(movieId)).toEqual({ averageRating: 3.7, reviewsCount: 3 });

    await request(app).put(`/api/reviews/${bobReview}`).set(auth(bob.token)).send({ rating: 1 }).expect(200);
    // (1 + 5 + 2) / 3 = 2.666... -> 2.7
    expect(await movieStats(movieId)).toEqual({ averageRating: 2.7, reviewsCount: 3 });

    await request(app).delete(`/api/reviews/${carolReview}`).set(auth(carol.token)).expect(204);
    expect(await movieStats(movieId)).toEqual({ averageRating: 1.5, reviewsCount: 2 });
  });

  it('resets to 0 (not NaN) once the last review is deleted', async () => {
    const reviewId = await createReview(movieId, bob.token);
    await request(app).delete(`/api/reviews/${reviewId}`).set(auth(bob.token)).expect(204);
    expect(await movieStats(movieId)).toEqual({ averageRating: 0, reviewsCount: 0 });
  });

  it('a comment-only update leaves the stats unchanged', async () => {
    const reviewId = await createReview(movieId, bob.token, { rating: 3, comment: 'x' });
    await request(app).put(`/api/reviews/${reviewId}`).set(auth(bob.token)).send({ comment: 'y' }).expect(200);
    expect(await movieStats(movieId)).toEqual({ averageRating: 3, reviewsCount: 1 });
  });

  it('does not affect other movies', async () => {
    const otherMovie = await createMovie(alice.token);
    await createReview(movieId, bob.token, { rating: 5, comment: 'x' });
    expect(await movieStats(otherMovie)).toEqual({ averageRating: 0, reviewsCount: 0 });
  });
});

describe('Cascade delete', () => {
  it("deleting a movie deletes all of its reviews, and only its reviews", async () => {
    const otherMovie = await createMovie(alice.token);
    await createReview(movieId, bob.token);
    await createReview(movieId, carol.token);
    const keptReview = await createReview(otherMovie, bob.token);

    await request(app).delete(`/api/movies/${movieId}`).set(auth(alice.token)).expect(204);

    expect(await Review.countDocuments({ movieId })).toBe(0);
    expect(await Review.findById(keptReview)).not.toBeNull();
    expect(await Movie.findById(movieId)).toBeNull();
    expect((await request(app).get(`/api/movies/${movieId}/reviews`)).status).toBe(404);
  });

  it('a forbidden movie delete keeps its reviews', async () => {
    await createReview(movieId, bob.token);
    await request(app).delete(`/api/movies/${movieId}`).set(auth(bob.token)).expect(403);
    expect(await Review.countDocuments({ movieId })).toBe(1);
  });
});

describe('Swagger docs', () => {
  it('documents all review endpoints', async () => {
    const res = await request(app).get('/api-docs.json');
    expect(res.status).toBe(200);
    const nested = res.body.paths['/api/movies/{movieId}/reviews'];
    const single = res.body.paths['/api/reviews/{id}'];
    expect(Object.keys(nested)).toEqual(expect.arrayContaining(['get', 'post']));
    expect(Object.keys(single)).toEqual(expect.arrayContaining(['get', 'put', 'delete']));
    expect(single.get.security).toBeUndefined();
    expect(nested.post.security).toEqual([{ bearerAuth: [] }]);
    expect(nested.get.security).toBeUndefined();
    expect(Object.keys(nested.post.responses)).toEqual(expect.arrayContaining(['201', '400', '401', '404', '409']));
  });
});
