# MOBIQUENZA Deployment & Operations

1. Copy `.env.example` to `.env` and populate strong random values for:
   - `CATALOG_DB_PASSWORD`, `IDENTITY_DB_PASSWORD`, `OFFERS_DB_PASSWORD`, `NEWS_DB_PASSWORD`
   - `JWT_SECRET` (32+ bytes), `INTERNAL_SERVICE_SECRET`
   - `ADMIN_API_KEY`, `SITE_URL`, `WEB_ORIGIN`
2. Validate Compose config:
   ```bash
   docker compose --env-file .env.example config -q
   ```
3. Build and start:
   ```bash
   docker compose up -d --build
   ```
4. Backups: Use `pg_dump` per database volume (`catalog-data`, `identity-data`, `offers-data`, `news-data`) before upgrades.
