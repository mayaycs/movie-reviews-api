# Project: Movie Reviews REST API (Assignment 1)

## Tech Stack & Core Rules
- **Runtime & Language:** Node.js, Express, TypeScript (`strict: true`, no `any`).
- **Database:** MongoDB with Mongoose (typed schemas `Schema<IEntity>`).
- **Validation:** Zod for all incoming request bodies, params, and query strings.
- **Auth:** JWT (`Access Token` + `Refresh Token` with **Refresh Token Rotation** & `Logout`) + `bcrypt` password hashing.
- **Testing:** Jest + Supertest (`ts-jest`, configure `roots: ['<rootDir>/src/']` in `jest.config.ts` to avoid running compiled tests in `dist/`). Include both Unit tests (Services) and Integration tests (API endpoints).
- **Docs:** Swagger (OpenAPI 3.0) via `swagger-jsdoc` & `swagger-ui-express` at `/api-docs` with `bearerAuth` security scheme.

## Strict Layered Architecture
Maintain strict separation of concerns across directories (designed to plug in an `llm.service.ts` in future assignments without touching controllers):
1. `src/routes/` -> Route definitions & middleware attachment only (remember `.bind()` if using class controllers).
2. `src/controllers/` -> Parse HTTP requests, call services, return HTTP status + JSON. NO DB calls or business logic here.
3. `src/services/` -> All business logic, ownership checks, rating calculations, and token rotation.
4. `src/models/` -> Mongoose schemas & TypeScript interfaces.
5. `src/middlewares/` -> JWT auth guard (`Authorization: Bearer <token>`), Zod validation middleware, centralized error handler.

## Domain & Business Logic Decisions
- **Users:** `email` (unique), `password` (hashed), `refreshTokens` (string array for rotation).
- **Movies:** `title` (string), `releaseYear` (number), `genre` (string[], at least one), `director` (string), `cast` (string[], optional, default `[]`), `description` (string, optional), `createdBy` (User ObjectId ref — the owner), `averageRating` (number, default 0), `reviewsCount` (number, default 0), plus `createdAt`/`updatedAt` timestamps.
- **Reviews:** `movieId` (Movie ObjectId ref), `userId` (User ObjectId ref), `rating` (1-5), `comment` (string). Enforce 1 review per user per movie.
- **Rating Sync:** Whenever a review is created, updated, or deleted, recalculate and update `averageRating` and `reviewsCount` on the parent Movie document (handle 0 reviews safely -> `averageRating: 0`, never `NaN`).
- **Permissions:**
  - `GET` endpoints (movies, movie details, movie reviews) are public.
  - `POST` endpoints (create movie, create review) require valid JWT (`401 Unauthorized` if missing/invalid).
  - `PUT` / `DELETE` endpoints require valid JWT AND `createdBy` (movies) / `userId` (reviews) match (`403 Forbidden` if not owner).

## Workflow & Engineering Discipline (TDD)
- Build feature by feature, layer by layer (`Model -> Service -> Controller -> Route -> Swagger`).
- Follow TDD: write tests covering both Happy Path and error cases (`400`, `401`, `403`, `404`), and verify `npm test` passes completely before moving on.
- Never modify files during a review step unless explicitly instructed to apply fixes.