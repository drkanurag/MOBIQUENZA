# MOBIQUENZA Architecture

MOBIQUENZA uses a service-oriented architecture orchestrated via Docker Compose and routed behind Nginx + Fastify API Gateway:

- `apps/web`: React 18, TypeScript, Vite 6, React Router 7, Motion for React, TanStack Query, Recharts, Lucide React.
- `services/api-gateway` (`:4000`): CORS with credentials, origin guard for cookie-authenticated mutations, session verification via `identity`, internal header stripping + `x-internal-secret` propagation, reverse proxy to `catalog`, `identity`, `offers`, and `news`.
- `services/catalog` (`:4001`): Smartphone catalogue, CSV non-destructive importer (`pg_try_advisory_lock(810041)`), normalized hardware filters, trigram + FTS search, comparison, Mobi AI, software support tracker, accessory compatibility, and `/sitemap.xml`. Owns `catalog` PostgreSQL database.
- `services/identity` (`:4002`): Scrypt password hashing, SHA-256 hashed `HttpOnly` cookie sessions (`user_sessions`), RBAC (`customer`, `editor`, `moderator`, `administrator`), password recovery, email verification, favorites, saved comparisons, price alerts, and news bookmarks. Owns `identity` PostgreSQL database.
- `services/offers` (`:4003`): Retailer links, `RetailerOfferProvider` abstraction, `price_history`, `evaluatePurchaseTiming`, `notification_outbox`, and admin-protected outbound click analytics. Owns `offers` PostgreSQL database.
- `services/news` (`:4004`): MOBIQUENZA Pulse publisher rights registry, SSRF-safe RSS/Atom ingestion (`fast-xml-parser`, DNS IP checks, `readLimitedBody`), advisory-locked refresh jobs (`news_import_jobs`), and cursor-paginated public endpoints. Owns `news` PostgreSQL database and has controlled `external-egress` network access.
