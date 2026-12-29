# Zmest deployment

Follow the [quick start](./QUICK_DEPLOY.md) to create the services.
[render.yaml](./render.yaml) is the configuration for a **single Render Free
web service** in Frankfurt, with PostgreSQL hosted separately on Neon.

## What runs on each deployment

Render builds from `main` with Node 22. The locked install includes TypeScript
for the postinstall build and the optional native Sharp packages for Linux.
The start command runs the compiled migration, then starts the HTTP and
WebSocket server on Render's assigned `PORT`. A migration failure stops startup.
The migration is safe to rerun on wake-up. It initializes the schema without
copying data from your computer.

Use a direct Neon connection string for the database owner so migrations can
create tables, functions and triggers. Keep `DATABASE_URL` private in Render.
Production forces `sslmode=verify-full` in the URL because [node-postgres
parses SSL parameters from the connection string](https://node-postgres.com/features/ssl).
Use a hostname with a valid certificate. Keep the generated `JWT_SECRET`
stable between deployments. Rotating it signs everyone out.

## Production authentication

The frontend and API must both use HTTPS. The configured `FRONTEND_URL` is
`https://yauhenmurachou.github.io`. Use the exact browser origin, without
`/Zmest` or a trailing slash. CORS and WebSocket origin checks use this value.
If you set a custom domain, change the Blueprint accordingly.

[Render terminates TLS](https://render.com/docs/web-services) before forwarding
requests over HTTP. [Free services cannot receive private network requests](https://render.com/docs/private-network).
The Blueprint opts into `RENDER_FREE_PROXY=true` only for this topology.
Express trusts one direct proxy hop on a Render web service. Authentication,
chat and WebSocket upgrades still require HTTPS. Check that the ingress
forwards `X-Forwarded-Proto: https` for both HTTPS and WSS.

Before upgrading the instance or exposing a second path to the listener,
remove `RENDER_FREE_PROXY` and configure `TRUSTED_PROXY_ADDRESSES` with the
verified IP addresses or CIDRs of your TLS proxies. The explicit list takes
precedence. Configure each proxy to overwrite forwarded headers.
Use `loopback` only for a local reverse proxy with an otherwise inaccessible
listener. See [Express proxy settings](https://expressjs.com/en/guide/behind-proxies/).

## Profile photos

The API accepts images up to 5 MiB plus multipart overhead. Sharp stores
96 px and 384 px WebP data URLs in PostgreSQL. No persistent disk is required.
Include `data:` in any frontend image policy. Monitor Neon storage as photos
and messages accumulate.

## General chat

Run one API process. One-use subscription tickets and live broadcasts are
local to that process. Forward upgrades for `/api/chat` to the same listener
as HTTP with the original browser origin. The server pings every 25 seconds.
Allow at least 60 seconds of idle time. Clients load the latest 100 messages
after reconnecting. Older rows remain in PostgreSQL.

## Verification

- Open `/health` and confirm HTTP 200 with a JSON status of `ok`. This checks
  the web process. A cold [Render Free instance](https://render.com/docs/free)
  can take about a minute to start.
- Open `/api/auth/me` without credentials. HTTP 401 means the transport
  check passed. A 403 requiring HTTPS points to the proxy settings above.
- From the Pages site, create a disposable account, log in with Remember me,
  refresh a protected route and verify your profile. Open Chat in two
  signed-in windows, send a message, reload and verify history. Log out and
  refresh to check signed-out navigation.
- If the API fails to start, check the migration result, database endpoint,
  credentials and Neon usage limits in the provider dashboards. Keep
  connection strings and auth responses out of logs and screenshots.
- If the browser stalls, verify the frontend was rebuilt with the actual
  Render HTTPS origin in `REACT_APP_API_URL`. Confirm `FRONTEND_URL` matches
  the Pages origin and that the browser can open the WSS connection.
