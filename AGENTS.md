# Working on be_zmest

This repository contains the social network REST API. It runs Express 4 on Node.js with strict TypeScript, PostgreSQL and npm. The browser application is maintained separately.

## Working agreements

- Inspect the relevant code and the working tree first. For changes that span layers, briefly explain the plan and the checks you will run.
- Keep the diff focused on the request. Preserve unrelated edits and leave incidental formatting, refactors and dependency upgrades out of scope.
- **DRY** — Reuse existing business rules, queries and helpers. For example, registration and profile edits share `usernameSchema` because both write `users.username`. Extract a helper when the same rule needs to change in multiple places.
- **KISS** — Prefer the simplest implementation that handles the supported inputs and failure cases. Use a function by default and introduce a class when shared state or lifecycle management warrants it.
- **YAGNI** — Build for the current requirement. Add abstractions, configuration and dependencies only when a concrete use case needs them.

## Local setup

- Use `npm ci` with the committed lockfile. Installation also runs the TypeScript build.
- If `.env` is missing, copy `.env.example` and set `DATABASE_URL` and `JWT_SECRET` locally.
- Run `npm run migrate` against a local test database to initialize the schema. Start the API with `npm run dev`. The health check is `GET /health`.

## Where changes belong

- `src/index.ts` checks the database connection and starts the listener. `src/app.ts` configures Express, mounts the domain routers under `/api` and installs the error handler last.
- Bind routes and middleware in `src/routes`. Reuse Zod schemas from `src/utils/validation.util.ts`. The current `validateBody` middleware checks the body and discards the parsed result. Use the parsed value when relying on Zod defaults or transformations.
- Keep HTTP handling in `src/controllers`, business rules and database access in `src/services`, and shared request and response types in `src/types`.
- Preserve each route's status codes, headers and response shape. Auth responses use `{ resultCode, messages, data }`, profile reads return the profile directly, and status reads return plain text.

## TypeScript and readability

- Follow the surrounding relative import and formatting conventions. Give variables and functions descriptive names. Use comments for non-obvious constraints and decisions.
- Prefer `type` aliases and let TypeScript infer local types. Avoid `any` and unchecked assertions. Narrow `unknown` at input boundaries and handle missing rows before accessing their fields.
- Use optional properties for values callers can omit and `null` for explicitly absent values where the contract allows it. Preserve existing wire formats, including an empty profile status.
- Use braces and early returns for edge cases. Write an explicit `if` for conditional side effects. Use `for...of` for sequential work and `.map()` for one-to-one transformations.

## Errors and authentication

- In Express 4, catch rejected promises in async handlers and call `next(error)` when the shared error handler should respond. Return after sending a response or forwarding an error.
- Handle a caught error, propagate it with its cause intact, or document why continuing is safe. For new error handling, branch on error types or PostgreSQL error codes. Keep internal errors out of client responses.
- Use structured log context such as the affected user ID when relevant. Keep passwords, hashes, tokens, connection strings and raw request bodies out of logs, commits and test output.
- Reuse the bcrypt and JWT helpers in `src/utils`. Protect private routes with `authenticateToken` and take the acting user ID from `request.user`. Check permission to access the target resource separately.
- Keep the production HTTPS check for `/api/auth` ahead of body parsing. See [production authentication](./DEPLOYMENT.md#production-authentication) for proxy configuration.

## PostgreSQL and concurrency

- Use the shared `pg.Pool` from `src/database/connection.ts` and pass values as query parameters. Allowlist any dynamic SQL identifiers.
- Let constraints enforce uniqueness under concurrent requests. For conditional writes, put the expected state and ownership checks in the `WHERE` clause and inspect `rowCount` or `RETURNING` before reporting success.
- Keep related writes atomic. For example, `updateProfile` updates `users.username` and `profiles.full_name` in one statement. When multiple statements need a transaction, use one checked-out client through `BEGIN` and `COMMIT`, roll back on failure and release it in `finally`.
- Keep schema changes in `src/database/migrate.ts` safe to rerun. Include an upgrade path for existing tables and verify both fresh and populated databases. `CREATE TABLE IF NOT EXISTS` alone cannot add a column to an existing table.

## Testing and verification

- Add or update tests for behavior changes. For a bug fix, reproduce the failure with a regression test when practical. Place Node tests in `src/__tests__/*.test.cjs` so the npm script discovers them.
- Run `npm run build` before a focused test such as `node --test src/__tests__/auth-transport.test.cjs`. Tests load the compiled modules from `dist`. Run `npm test` for the strict TypeScript build and full regression suite before finishing code changes.
- Exercise the affected route's success and failure cases. For auth changes, check registration, login and an authenticated read together. For related writes, verify that a failed operation leaves the database consistent.
- Use [TESTING.md](./TESTING.md) for request examples. `bash test-api.sh` creates local data, prints login responses and skips most authenticated checks with its default token. Use disposable accounts and redact the output.
- Keep assertions and compiler checks intact. Report what passed, what failed and any gaps in verification. Update the testing and deployment examples when changing a public API contract.
