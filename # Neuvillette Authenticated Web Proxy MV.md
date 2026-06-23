# Neuvillette Authenticated Web Proxy MVP

## Summary
- Build a new monorepo in the empty `/Users/rakko/Documents/Neuvillette` repo: Vite React frontend + Fastify TypeScript backend.
- Product shape: a browser-like React page with URL bar and embedded proxied browsing area.
- Security boundary: the site may be public, but proxy access is only available after Priestess login. No unauthenticated open proxy mode.
- Proxy engine: use Scramjet instead of hand-rolled HTML/JS/CSS rewriting, served behind backend auth middleware. Current docs describe Scramjet as Service Worker based, with request interception, rewriting, transport, and emulated cookie storage.
- Visual direction: clean Yohaku-style web UI by default, unless later replaced by another design system.

## Key Changes
- Frontend:
  - React app with login state, top browser bar, URL input, back/forward/reload controls, logout, and proxy frame.
  - Login reads Phainon app bootstrap config, redirects to the returned Priestess `login_url`, then consumes `/auth/callback#login_code=...` on the frontend.
  - Register Scramjet Service Worker only after `/api/session` confirms an authenticated user.
  - On logout or user change, clear proxy IndexedDB/cache/local storage to avoid one user inheriting another user’s target-site sessions.
- Backend:
  - Fastify server serves the React build, Scramjet static assets, Service Worker file, and authenticated proxy transport endpoints.
  - Priestess/Phainon native bridge: `app_id + return_to -> login_code -> token/session`, with no generic `openid-client` flow.
  - Store Phainon refresh tokens server-side only; browser receives only Neuvillette's own HttpOnly session.
  - Signed HTTP-only app session cookie with `Secure`, `SameSite=Lax`, and production-only HTTPS requirement.
  - SSRF protection for proxied destinations: allow only `http`/`https`, block localhost/private/reserved/metadata IP ranges, re-check DNS after redirects, cap redirect count, and log only normalized hostnames, not full URLs or credentials.
- Config and deployment:
  - `.env.example` includes `PRIESTESS_API_BASE_URL`, `PRIESTESS_APP_ID`, `APP_BASE_URL`, `SESSION_SECRET`, `PROXY_ALLOWED_HOSTS=*`, and rate-limit settings.
  - Secrets are never committed. Production secret setup should use 1Password CLI items and export them into Docker/systemd environment files.
  - Add Dockerfile + `docker-compose.yml` for Debian deployment behind Caddy or Nginx HTTPS reverse proxy.

## Public Interfaces
- `GET /api/session`: returns authenticated user id/email/display name and proxy readiness.
- `GET /auth/login`: server-side fallback that redirects to the Priestess `login_url`.
- `GET /auth/callback`: serves the React callback page.
- `POST /auth/callback`: consumes `login_code`, validates `/me`, and creates the app session.
- `POST /auth/logout`: destroys app session and tells the frontend to purge proxy storage.
- Auth-protected static/proxy routes:
  - `/scram/*` for Scramjet assets.
  - `/sw.js` for the proxy Service Worker.
  - `/controller/*`, `/bare-transport/*`, `/bare/*`, and `/bare-session/*` for Scramjet transport.
- No route should expose arbitrary proxying before auth passes.

## Test Plan
- Unit tests:
  - URL validation blocks `file:`, `ftp:`, localhost, private IPs, link-local, and cloud metadata addresses.
  - Priestess callback hash parsing covers `login_code`, `auth_error`, and missing code.
  - Auth middleware denies all proxy routes when unauthenticated.
  - Refresh rotation stores new refresh tokens server-side and logout revokes the latest token.
  - Logout response includes the frontend purge signal.
- Integration tests:
  - Unauthenticated user can load the public shell but cannot register/use proxy routes.
  - Authenticated dev test user can open `https://www.google.com` or another public test URL through the proxy frame.
  - Different app users do not share proxy storage after logout/user switch.
- Browser verification:
  - Run local dev server and verify login gate, URL entry, frame navigation, reload, and logout purge in a real browser.
  - Confirm the UI fits desktop and mobile widths without text overlap.
- Build checks:
  - `pnpm typecheck`, `pnpm lint`, `pnpm test`, and production Docker build.

## Assumptions
- MVP will not support unauthenticated arbitrary public proxy access.
- MVP supports multiple app users through Priestess, but each user’s target-site login state is isolated and cleared on logout/user switch.
- Google and other complex sites may still be partial because Service Worker rewriting cannot guarantee every site, login flow, CAPTCHA, media flow, or anti-bot path.
- Use current package choices verified during planning: `@mercuryworkshop/scramjet` and `fastify`.
- Sources checked: [Scramjet setup docs](https://docs.titaniumnetwork.org/proxies/scramjet/), [Scramjet architecture docs](https://mercuryworkshop-scramjet.mintlify.app/concepts/architecture), [Scramjet installation docs](https://mercuryworkshop-scramjet.mintlify.app/installation), and [MercuryWorkshop/scramjet GitHub](https://github.com/MercuryWorkshop/scramjet).
