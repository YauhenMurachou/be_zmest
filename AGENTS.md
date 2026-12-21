# Working on be_zmest

This repository contains the social network REST API. It runs Express 4 on Node.js with strict TypeScript, PostgreSQL and npm. The browser application is maintained separately.

## Setup and verification

- Use `npm ci` with the committed lockfile. Installation also runs the TypeScript build.
- Copy `.env.example` to `.env` for local development and set `DATABASE_URL` and `JWT_SECRET`. Keep credentials and tokens out of commits, logs and test output.
- Run `npm run migrate` against a local test database to initialize the schema. Start the API with `npm run dev`. The health check is `GET /health`.
- Run `npm test` to compile with the strict TypeScript configuration and run the Node regression tests. Exercise the changed route and its failure cases. Use [TESTING.md](./TESTING.md) for request examples. The smoke script `bash test-api.sh` creates data on localhost and skips most authenticated checks with its default token.

## Where changes belong

- `src/index.ts` checks the database connection and starts the listener. `src/app.ts` configures Express, mounts the domain routers under `/api` and installs the error handler last.
- Bind routes and middleware in `src/routes`. Validate request bodies with the Zod schemas in `src/utils/validation.util.ts` and `validateBody` where applicable. In controllers, translate HTTP input and service results into the route’s existing status, headers and response shape. Forward async errors to `next` when the shared error handler should handle them.
- Keep business rules and parameterized SQL in `src/services`. Use the shared `pg.Pool` from `src/database/connection.ts`. For multi-step transactions, check out one client, roll back on failure and release it in `finally`.
- Update schema initialization in `src/database/migrate.ts`. Make schema changes work on existing installations as well as fresh databases. `CREATE TABLE IF NOT EXISTS` alone cannot add a column to an existing table.
- Keep shared request and response types in `src/types`. Preserve the API’s per-route contracts, including the `resultCode`, `messages` and `data` envelope on auth and mutation endpoints, and the direct payloads on profile and list reads.

## Authentication changes

Use the existing bcrypt helpers for password storage and verification, the JWT helper for token issuance and the auth middleware for protected routes. Check registration, login and an authenticated read together when changing that flow. Update the client examples in the deployment and testing guides when a public request contract changes.
