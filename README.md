# Rakko Search

Authenticated Rakko Search MVP: a public React search shell powered by DuckDuckGo Lite, with a Priestess-gated Scramjet browsing area. The internal project/package codename remains Neuvillette.

## What is included

- Vite React frontend with a Rakko Search home shell and compact browser UI.
- Fastify TypeScript backend with Priestess `login_code` exchange, one-time auth state binding, signed HTTP-only session cookies, server-side refresh token storage, and logout storage purge.
- Scramjet v2 alpha assets, controller runtime, Service Worker, and bare transport served only after authentication.
- Bare transport backend protected by the same session cookie on HTTP and WebSocket upgrade paths.
- SSRF guard for proxied destinations: only `http`/`https`, no credentials, no localhost/private/reserved/metadata IP ranges, DNS checked on every outbound request, and optional host allowlist.
- Optional `PROXY_SECURITY_BLOCKED_HOSTS` denylist for destinations that must fail with the higher-level security message instead of being proxied.

## Local setup

```bash
pnpm install
cp .env.example .env
```

Local development uses `/auth/dev-login` by default, so the UI will not call Priestess/OIDC when you click login. To test the real Priestess login flow locally, set `DEV_AUTH_ENABLED=false` and make Phainon allow `http://localhost:5173` and `http://localhost:5173/auth/callback` for `PRIESTESS_APP_ID`; dev auth is always rejected in production.

```bash
pnpm build
pnpm start
```

Open `http://localhost:5173` during Vite development, or the `APP_BASE_URL` origin for a built deployment.

## Checks

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

## Secret handling

Do not commit `.env`. For production, keep `SESSION_SECRET` in 1Password and export it into the process environment through your deployment runner, systemd unit, or Docker secret flow. Priestess refresh tokens stay server-side and are never written to browser storage. Login callbacks must pass the short-lived state created by `/auth/login/start`; the server verifies it against an HttpOnly state cookie before exchanging `login_code`.
