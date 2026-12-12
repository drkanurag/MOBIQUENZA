# MOBIQUENZA Security Controls

- **Authentication**: Scrypt password hashing; opaque 32-byte random session tokens stored as SHA-256 hashes in `user_sessions`; delivered exclusively in `HttpOnly`, `SameSite=Lax` cookies (`mobiquenza_session`). No auth tokens stored in `localStorage`.
- **CSRF & Origin Guard**: State-changing cookie-authenticated requests at `api-gateway` require an `Origin` matching `WEB_ORIGIN`.
- **Internal Service Trust**: `api-gateway` resolves sessions via `identity` `/auth/me`, attaches verified `x-user-id`, `x-user-email`, `x-user-role` alongside `x-internal-secret` (`INTERNAL_SERVICE_SECRET`), and downstream services validate `x-internal-secret` before trusting role headers.
- **Admin Endpoints**: Deny-by-default (`ADMIN_API_KEY` via `timingSafeEqual`, or verified `administrator` / `editor` / `moderator` role) with `Cache-Control: no-store` and `admin_audit_log`.
- **Service Worker**: `apps/web/public/sw.js` caches only an explicit public catalog/news allowlist with `credentials: "omit"` and skips `Cache-Control: private|no-store`.
- **Containers**: Backend microservices run as non-root `node` user with `read_only: true`, `no-new-privileges:true`, and `cap_drop: [ALL]`.
