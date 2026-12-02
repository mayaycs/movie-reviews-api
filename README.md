# Movie Reviews API

A REST API for a movie catalog with user reviews, built with **Node.js, Express 5, TypeScript (strict), MongoDB/Mongoose, Zod and JWT**.

Users register and log in, add movies (title, release year, genres, director, cast, description), search them, and review them (1–5 stars + comment). Each movie keeps an up-to-date `averageRating` and `reviewsCount`. Authentication uses short-lived access tokens plus refresh tokens with **rotation and reuse detection**.

---

## Table of contents

- [Tech stack](#tech-stack)
- [Prerequisites](#prerequisites)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [npm scripts](#npm-scripts)
- [API documentation (Swagger)](#api-documentation-swagger)
- [Authentication flow](#authentication-flow)
- [API endpoints](#api-endpoints)
- [Error format](#error-format)
- [Project structure](#project-structure)
- [Testing](#testing) (incl. [manual API testing with `requests.rest`](#manual-api-testing-requestsrest))
- [Architecture notes & known limitations](#architecture-notes--known-limitations)

---

## Tech stack

| Concern        | Choice                                                                 |
| -------------- | ---------------------------------------------------------------------- |
| Runtime        | Node.js, Express 5 (async errors forwarded automatically)              |
| Language       | TypeScript, `strict: true`, no `any`                                   |
| Database       | MongoDB via Mongoose (typed schemas)                                   |
| Validation     | Zod — request body, route params and query strings; also env vars     |
| Auth           | JWT access + refresh tokens, refresh token rotation, bcrypt hashing    |
| Docs           | OpenAPI 3.0 via `swagger-jsdoc` + `swagger-ui-express`                 |
| Testing        | Jest + Supertest + `mongodb-memory-server` (unit + integration)        |

## Prerequisites

- **Node.js 24+** (the Jest config is loaded with Node's built-in TypeScript support)
- **npm**
- **MongoDB** reachable from the app (local install, Docker, or MongoDB Atlas) — only needed to *run* the server. Tests use an in-memory MongoDB and need no database.

Quick local MongoDB with Docker:

```bash
docker run -d --name movie-mongo -p 27017:27017 mongo:7
```

## Getting started

```bash
git clone https://github.com/mayaycs/movie-reviews-api.git
cd movie-reviews-api
npm install
cp .env.example .env      # then edit the secrets (see below)
npm run dev               # http://localhost:3000, docs at http://localhost:3000/api-docs
```

Production build:

```bash
npm run build
npm start
```

## Environment variables

All variables are validated with Zod at startup (`src/config/env.ts`); the server refuses to start and lists every problem if something is missing or invalid. Copy `.env.example` to `.env` and adjust:

| Variable                 | Required | Default       | Description                                                                                         |
| ------------------------ | -------- | ------------- | --------------------------------------------------------------------------------------------------- |
| `NODE_ENV`               | no       | `development` | `development`, `test` or `production`                                                               |
| `PORT`                   | no       | `3000`        | HTTP port                                                                                           |
| `MONGO_URI`              | **yes**  | —             | MongoDB connection string, e.g. `mongodb://localhost:27017/movie-reviews`                           |
| `JWT_ACCESS_SECRET`      | **yes**  | —             | Secret for signing access tokens, **at least 16 characters**                                        |
| `JWT_REFRESH_SECRET`     | **yes**  | —             | Secret for signing refresh tokens, at least 16 characters and **different from the access secret** |
| `JWT_ACCESS_EXPIRES_IN`  | no       | `15m`         | Access token lifetime                                                                               |
| `JWT_REFRESH_EXPIRES_IN` | no       | `7d`          | Refresh token lifetime                                                                              |

Durations are a positive integer followed by `s`, `m`, `h` or `d` — e.g. `3600s`, `15m`, `12h`, `7d`.

Generate strong secrets with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

> `.env` is git-ignored. Never commit real secrets.

## npm scripts

| Script                  | What it does                                                     |
| ----------------------- | ---------------------------------------------------------------- |
| `npm run dev`           | Start the server with hot reload (`tsx watch src/server.ts`)    |
| `npm run build`         | Compile to `dist/` (tests excluded, via `tsconfig.build.json`)   |
| `npm start`             | Run the compiled server (`node dist/server.js`)                  |
| `npm test`              | Run all tests (in-memory MongoDB)                                |
| `npm run test:unit`     | Unit tests only (`src/tests/unit`)                               |
| `npm run test:integration` | Integration / API tests only (`src/tests/integration`)        |
| `npm run test:coverage` | Run tests with a coverage report                                 |
| `npm run typecheck`     | Type-check the whole project (`tsc --noEmit`)                    |

## API documentation (Swagger)

With the server running:

- **Swagger UI:** <http://localhost:3000/api-docs>
- **Raw OpenAPI JSON:** <http://localhost:3000/api-docs.json>

Protected endpoints use the `bearerAuth` scheme: click **Authorize** in Swagger UI and paste an access token (without the `Bearer ` prefix). The generated spec is validated against the OpenAPI 3.0 schema in the test suite.

## Authentication flow

```
register / login ──► { accessToken (15m), refreshToken (7d) }
        │
        ├─ call protected endpoints with   Authorization: Bearer <accessToken>
        │
        ├─ access token expired?  POST /api/auth/refresh { refreshToken }
        │                          ──► NEW { accessToken, refreshToken }  (old refresh token is now dead)
        │
        └─ POST /api/auth/logout { refreshToken }  ──► that session ends
```

**How it works**

- Passwords are hashed with **bcrypt** (10 rounds). Passwords are 6–72 characters (bcrypt ignores bytes past 72).
- Access and refresh tokens are signed with **different secrets**, so one can never be used as the other.
- Each login/registration starts a **session**: the refresh token's **SHA-256 hash** is stored on the user (`refreshTokens`), never the token itself — a database leak doesn't expose usable tokens.
- A user can have at most **10 active sessions**; starting an 11th drops the oldest one.
- **Refresh token rotation:** `POST /api/auth/refresh` atomically consumes the presented token and issues a new pair. Each refresh token works **once**.
- **Reuse detection:** if a correctly signed refresh token is presented that is no longer on record (already rotated, logged out, or evicted), it is treated as stolen: **all of that user's sessions are revoked** and the API returns `403`. The user must log in again.
- **Login hardening:** unknown email and wrong password return the same `401 Invalid email or password`, and a bcrypt comparison runs in both cases so response timing doesn't reveal which emails are registered.

## API endpoints

Base path: `/api`. 🔒 = requires `Authorization: Bearer <accessToken>`. 👤 = only the resource owner (movie creator / review author).

### Auth

| Method | Path                 | Auth | Success | Description                                          |
| ------ | -------------------- | ---- | ------- | ---------------------------------------------------- |
| POST   | `/api/auth/register` |      | 201     | Create a user; returns `{ user, accessToken, refreshToken }` |
| POST   | `/api/auth/login`    |      | 200     | Log in; returns `{ user, accessToken, refreshToken }` |
| POST   | `/api/auth/refresh`  |      | 200     | Rotate a refresh token; returns a new token pair     |
| POST   | `/api/auth/logout`   |      | 200     | Invalidate the given refresh token (one session)     |
| GET    | `/api/auth/me`       | 🔒   | 200     | The current user                                      |

### Movies

| Method | Path              | Auth   | Success | Description                                                                 |
| ------ | ----------------- | ------ | ------- | --------------------------------------------------------------------------- |
| GET    | `/api/movies`     |        | 200     | List movies, newest first. Query: `genre`, `year`, `search`, `page`, `limit` |
| POST   | `/api/movies`     | 🔒     | 201     | Create a movie (caller becomes `createdBy`)                                 |
| GET    | `/api/movies/by-title/:title` |  | 200 | Movies whose title matches **exactly** (case-insensitive), newest release first; `404` if none |
| GET    | `/api/movies/:id` |        | 200     | Movie details incl. `averageRating` and `reviewsCount` (total reviews)     |
| PUT    | `/api/movies/:id` | 🔒 👤 | 200     | Partially update a movie                                                    |
| DELETE | `/api/movies/:id` | 🔒 👤 | 204     | Delete a movie **and all of its reviews**                                   |

- `genre` — case-insensitive exact match against any of the movie's genres
- `search` — case-insensitive substring match on title, director or any cast member
- `by-title/:title` — exact title lookup. Titles aren't unique (e.g. *Dune* 1984 and 2021), so it returns `{ movies: [...] }` with every match. URL-encode the title (`/api/movies/by-title/The%20Dark%20Knight`).
- `page` ≥ 1 (default 1), `limit` 1–100 (default 10). List responses include `pagination: { page, limit, total, totalPages }`.

Movie fields:

| Field           | Type      | Rules                                                                          |
| --------------- | --------- | ------------------------------------------------------------------------------ |
| `title`         | string    | required, 1–200 chars                                                          |
| `releaseYear`   | integer   | required, 1888 – current year + 5                                              |
| `genre`         | string[]  | required, 1–10 entries (≤ 50 chars each), duplicates removed case-insensitively |
| `director`      | string    | required, 1–100 chars                                                          |
| `cast`          | string[]  | optional (default `[]`), ≤ 50 entries (1–100 chars each), duplicates removed    |
| `description`   | string    | optional, ≤ 2000 chars                                                         |
| `createdBy`     | ObjectId  | server-set: the user who created the movie (only they can edit/delete it)     |
| `averageRating` | number    | server-computed, 0–5, 1 decimal place                                          |
| `reviewsCount`  | integer   | server-computed: total number of reviews                                       |

Server-controlled fields are ignored if sent. On update (`PUT`), any subset of the editable fields may be sent; omitted fields are left unchanged.

### Reviews

| Method | Path                            | Auth   | Success | Description                                                        |
| ------ | ------------------------------- | ------ | ------- | ------------------------------------------------------------------ |
| GET    | `/api/movies/:movieId/reviews`  |        | 200     | A movie's reviews, newest first, with author `{ _id, email }`. Query: `page`, `limit` |
| POST   | `/api/movies/:movieId/reviews`  | 🔒     | 201     | Review a movie — **one review per user per movie** (`409` otherwise) |
| GET    | `/api/reviews/:id`              |        | 200     | A single review, with author `{ _id, email }`                       |
| PUT    | `/api/reviews/:id`              | 🔒 👤 | 200     | Update your review's `rating` and/or `comment`                      |
| DELETE | `/api/reviews/:id`              | 🔒 👤 | 204     | Delete your review                                                  |

Review body: `rating` (integer 1–5), `comment` (1–2000 characters, trimmed).

**Rating sync:** every review create/update/delete recalculates the parent movie's `averageRating` (rounded to 1 decimal place; `0` when there are no reviews — never `NaN`) and `reviewsCount`.

### Other

| Method | Path             | Description                                   |
| ------ | ---------------- | --------------------------------------------- |
| GET    | `/health`        | `{ status: "ok", db: "connected" \| "disconnected" }` |
| GET    | `/api-docs`      | Swagger UI                                    |
| GET    | `/api-docs.json` | OpenAPI 3.0 spec                              |

## Error format

Every error is JSON with a `message`, and validation errors add `details`:

```json
{
  "message": "Validation failed",
  "details": [{ "path": "rating", "message": "rating must be at most 5" }]
}
```

| Status | When                                                                                  |
| ------ | ------------------------------------------------------------------------------------- |
| 400    | Invalid body / params / query (Zod), malformed JSON, malformed ObjectId               |
| 401    | Missing, invalid or expired access token; bad credentials; invalid refresh token      |
| 403    | Not the owner of the movie/review; refresh token reuse detected                       |
| 404    | Movie, review, user or route not found                                                |
| 409    | Email already registered; user already reviewed this movie                            |
| 413    | Request body larger than 100 kB                                                       |
| 415    | Unsupported request body charset                                                      |
| 500    | Unexpected error (details are logged server-side, never returned)                     |

## Project structure

```
src/
├── app.ts               # Express app factory (middleware, routes, docs, error handler)
├── server.ts            # Entry point: connect DB, listen, graceful shutdown
├── config/              # env validation (Zod), DB connection, Swagger setup
├── routes/              # Route definitions + middleware + Swagger JSDoc only
├── controllers/         # Parse HTTP input, call services, send status + JSON
├── services/            # Business logic: auth/tokens, ownership checks, rating sync
├── models/              # Mongoose schemas + TypeScript interfaces
├── schemas/             # Zod request schemas (and shared pagination helpers)
├── middlewares/         # JWT auth guard, Zod validate, centralized error handler
├── utils/               # AppError, requireUserId
├── types/               # Express Request augmentation (req.user)
└── tests/
    ├── helpers/         # Test env vars + in-memory MongoDB lifecycle
    ├── unit/            # Services, env, error handler, OpenAPI spec
    └── integration/     # Full HTTP tests per module via Supertest
```

The layering is strict: **routes → controllers → services → models**. Controllers never touch the database, and all business rules live in services, so a future service (e.g. an `llm.service.ts`) can be added without touching controllers.

## Testing

```bash
npm test               # all tests
npm run test:coverage  # with coverage
npx jest src/tests/integration/reviews.test.ts   # a single file
```

The suite covers the three levels the project calls for, written test-first (TDD: a failing test, then the code that makes it pass):

| Level           | Where                     | What it covers                                                                                           |
| --------------- | ------------------------- | -------------------------------------------------------------------------------------------------------- |
| **Unit**        | `src/tests/unit/`         | Each service on its own (auth, tokens, movies, reviews incl. rating maths), env validation, error mapping, OpenAPI spec validity |
| **Integration** | `src/tests/integration/`  | The full stack wired together — routes → middleware (auth guard, Zod) → controllers → services → MongoDB |
| **API**         | `src/tests/integration/`  | Every endpoint called over HTTP with Supertest, asserting status codes and JSON bodies: happy path, `400 / 401 / 403 / 404 / 409 / 413 / 415` |

- Each test file gets its own **in-memory MongoDB** (`mongodb-memory-server`), wiped between tests — no local database required. The first run downloads a `mongod` binary.
- Notable scenarios: refresh token rotation and reuse detection, session cap, ownership checks, duplicate reviews, rating recalculation on create/update/delete (including back to 0), cascade delete, cast search.

### Manual API testing (`requests.rest`)

[`requests.rest`](requests.rest) walks through the whole API end to end against a running server: register, login, refresh; create, list, search, get, update and delete movies (with `cast` and `description`); create, list, get, update and delete reviews; cascade delete; logout; and refresh token reuse detection. It also includes the `400 / 401 / 403 / 404 / 409` error cases.

1. Install the VS Code [REST Client](https://marketplace.visualstudio.com/items?itemName=humao.rest-client) extension.
2. Start the server with `npm run dev`. The file targets `http://localhost:3000`; change `@baseUrl` at the top if needed.
3. Open `requests.rest` and click **Send Request** on each request **in order**. Later requests reuse the ids and tokens returned by earlier ones.

Each request title states the expected status (e.g. `Expect: 201`). On a database that already has the two test users, the two register requests return `409`; that is expected, and the rest of the flow still works.

## Architecture notes & known limitations

- **Access tokens are stateless.** After logout or a reuse-detected revocation, an already-issued access token keeps working until it expires (15 minutes by default). Keep `JWT_ACCESS_EXPIRES_IN` short.
- **Session cap & reuse detection interact.** When a user exceeds 10 sessions the oldest is evicted; if that evicted refresh token is used later it is indistinguishable from a reused one, so all of the user's sessions are revoked.
- **Concurrent refresh calls** with the same refresh token (e.g. two browser tabs) — one succeeds, the other is treated as reuse and revokes all sessions. Clients should serialize refreshes.
- **No transactions.** Rating sync and the movie → reviews cascade delete are separate MongoDB operations (transactions require a replica set). Stats are always recomputed from scratch, so a rare race between simultaneous reviews self-corrects on the next review change; a review created while its movie is being deleted could be orphaned.
- **Cross-module coupling.** The movie service deletes reviews directly via the `Review` model, and the review service updates the movie's rating fields via the `Movie` model.
- **Reviewer emails are public.** `GET /api/movies/:movieId/reviews` returns each author's email (by requirement); in a real product you'd expose a display name instead.
- **Not included:** rate limiting (e.g. on login), security headers (`helmet`), CORS configuration. Add these before exposing the API publicly.
- **Duplicate prevention** for reviews is enforced twice: a service-level check (clean `409`) and a unique compound index `{ movieId, userId }` that also catches concurrent requests.
