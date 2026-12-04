# Mobiquenza

Mobiquenza is an India-focused phone discovery site for smartphones catalogued from 2022 onward. The catalog is populated from the supplied source exports; retailer links open India search results rather than guaranteed product listings.

## Architecture

```text
Browser
  └── Web app (React + Vite, served by Nginx)
       └── API gateway (Fastify)
            ├── Catalog service (Fastify + PostgreSQL)
            ├── Identity service (Fastify + PostgreSQL)
            └── Offers service (Fastify + PostgreSQL)
```

The gateway is the only API entry point. Services own separate PostgreSQL databases and expose domain-specific APIs. Phone search/filtering is served by the catalog service; brand/year use a B-tree index and search text uses a GIN-indexed generated full-text document built from product and specification fields. Product details reference accessory records through a many-to-many fitment table. The identity service owns users and favorites; favorites store phone slugs without a cross-service database foreign key. The offers service creates retailer search links from a fixed host allowlist and records outbound clicks.

### Data model

- `phones`: stable source ID and slug, launch/source metadata, catalogued price, availability status, and structured source attributes.
- `phone_specifications`: normalized, source-linked specification/value rows for detailed views and search.
- `launch_review_candidates`: models held out of the public catalog until their India launch is reviewed.
- `catalog_coverage`: annual counts, source definitions, workbook caveats, and source index displayed separately from the phone catalog.
- `catalog_import_state`: checksum and import counts for the bundled source dataset.
- `accessories`: reusable accessory category and description.
- `phone_accessories`: suggested accessory categories for a phone; this is not proof of product fitment.
- `users`: unique normalized email and salted scrypt password hash.
- `favorites`: user-owned phone slugs.
- `outbound_clicks`: retailer, search query, and event timestamp.

The bundled CSV exports contain 1,330 catalog entries, 63,807 sourced specification rows, 275 launch-review candidates, and the workbook's coverage/source notes. The catalog service validates references and imports these rows transactionally at startup; a SHA-256 checksum avoids re-importing an unchanged dataset. Review candidates are shown in a separate, clearly unconfirmed queue and never mixed into public phone search. Search and filters paginate through the complete catalog. The site supports light/dark themes and follows the operating-system preference until a visitor saves a choice.

The supplied source marks current India availability as not established for all 1,330 entries. The site therefore labels availability as unverified, identifies the source and check date, and treats any listed price as a source price rather than a live quote. Retailer links are searches, not confirmed product listings. Accessory links are model searches, not verified compatibility records; confirm fit and charging support with the seller. Product-photo URLs are rendered in the catalog, product dialog, and comparison view; each record retains its image source and rights note. Rear-view assets bundled with the app retain their author and Creative Commons attribution in the product dialog. Confirm source terms and image rights before a public deployment.

## Run locally with containers

1. Copy `.env.example` to `.env`.
2. Replace all four placeholder secrets. `JWT_SECRET` must contain at least 32 bytes. Keep `.env` private.
3. From PowerShell, run:

   ```powershell
   docker compose up --build
   ```

4. Open `http://localhost:8080`.

The web app is exposed on port 8080. API and database containers are internal to the Compose networks. Each database has its own persistent named volume.

## Run services without containers

Requirements: Node.js 24+ and PostgreSQL 16+ with separate `catalog`, `identity`, and `offers` databases. Run `npm install`, then start each service in its own terminal with its own `DATABASE_URL`; the identity service also needs `JWT_SECRET` (at least 32 bytes). Start the frontend separately with `npm run dev:web`. The Vite app is available at `http://localhost:5173` and proxies `/api` to the gateway on port 4000.

Build all workspaces with `npm run build`.

The catalog service expects the four supplied CSV exports in `services/catalog/data/`. To refresh the data, replace those files with the latest exports and restart the catalog service; the importer validates required fields, launch years, URLs, and specification-to-phone references before committing the new dataset.

## API outline

- `GET /api/catalog/phones?q=&brand=&yearFrom=&yearTo=&page=&pageSize=`
- `GET /api/catalog/brands`
- `GET /api/catalog/catalog-info`
- `GET /api/catalog/launch-review?page=&pageSize=`
- `GET /api/catalog/phones/:slug`
- `POST /api/auth/register` and `POST /api/auth/login`
- `GET /api/auth/favorites` (Bearer token)
- `POST|DELETE /api/auth/favorites/:slug` (Bearer token)
- `GET /api/offers?q=` and `GET /api/offers/outbound?retailer=&q=`
- `GET /health` on each service

## Production checklist

This repository is a deployable starter, not a fully operated production service. Before public launch:

- Replace local email/password authentication with a managed OIDC provider or complete account lifecycle (email verification, recovery, rate limiting, abuse monitoring, and refresh/revocation policy).
- Use managed PostgreSQL with backups, migrations, TLS, least-privilege users, and monitored connection pools.
- Add catalog editorial/source verification, timestamped market availability, retailer/affiliate program approval, and scheduled link checks.
- Add API rate limits, centralized secrets, structured log redaction, metrics/tracing, security headers, CSP, and CI/CD image scanning.
- Deploy services independently behind a TLS-terminating load balancer; use an external gateway/ingress and managed databases rather than relying on a single Compose host for scale or high availability.

## Catalog source notes

The included source exports are sourced primarily from Gadgets Now (729 entries) and BestPurifier.in (492 entries), checked as of 2026-11-27. The catalog retains source URLs and does not imply that either source is an official manufacturer listing. The workbook explicitly says its prices and current selling status require confirmation. Verify India launch details, specifications, current availability, prices, and accessory fit against manufacturer and retailer sources before publishing or buying.
