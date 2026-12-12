import Fastify from "fastify";
import { Pool } from "pg";
import { fileURLToPath } from "node:url";
import { accessoryTypes } from "./seed.js";
import { importCatalogDataset } from "./import-data.js";

const app = Fastify({ logger: true });
const pool = process.env.DATABASE_URL
  ? new Pool({ connectionString: process.env.DATABASE_URL })
  : new Pool();

async function initializeDatabase(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS phones (
      slug TEXT PRIMARY KEY,
      source_phone_id TEXT,
      brand TEXT NOT NULL,
      model TEXT NOT NULL,
      release_year SMALLINT NOT NULL CHECK (release_year >= 2022),
      category TEXT NOT NULL,
      summary TEXT NOT NULL,
      specs JSONB NOT NULL,
      color TEXT NOT NULL,
      manufacturer_url TEXT,
      india_launch_date DATE,
      launch_date_evidence TEXT,
      model_scope TEXT,
      price_inr INTEGER,
      price_basis TEXT NOT NULL DEFAULT '',
      price_information TEXT NOT NULL DEFAULT '',
      market_availability_status TEXT NOT NULL DEFAULT 'Not established',
      source_name TEXT,
      source_url TEXT,
      manufacturer_reference_urls TEXT,
      checked_as_of DATE,
      attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
      network_5g_status TEXT NOT NULL DEFAULT 'unknown'
        CHECK (network_5g_status IN ('supported', 'not_supported', 'unknown')),
      search_document TSVECTOR GENERATED ALWAYS AS (
        to_tsvector('simple', brand || ' ' || model || ' ' || category || ' ' || summary || ' ' || specs::text)
      ) STORED,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS source_phone_id TEXT;
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS manufacturer_url TEXT;
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS india_launch_date DATE;
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS launch_date_evidence TEXT;
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS model_scope TEXT;
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS price_inr INTEGER;
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS price_basis TEXT NOT NULL DEFAULT '';
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS price_information TEXT NOT NULL DEFAULT '';
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS market_availability_status TEXT NOT NULL DEFAULT 'Not established';
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS source_name TEXT;
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS source_url TEXT;
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS manufacturer_reference_urls TEXT;
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS checked_as_of DATE;
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS attributes JSONB NOT NULL DEFAULT '{}'::jsonb;
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS network_5g_status TEXT NOT NULL DEFAULT 'unknown'
      CHECK (network_5g_status IN ('supported', 'not_supported', 'unknown'));
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS search_document TSVECTOR GENERATED ALWAYS AS (
      to_tsvector('simple', brand || ' ' || model || ' ' || category || ' ' || summary || ' ' || specs::text)
    ) STORED;
    CREATE INDEX IF NOT EXISTS phones_brand_year_idx ON phones (brand, release_year DESC);
    CREATE INDEX IF NOT EXISTS phones_search_document_gin_idx ON phones USING GIN (search_document);
    CREATE INDEX IF NOT EXISTS phones_5g_status_idx ON phones (network_5g_status);
    CREATE UNIQUE INDEX IF NOT EXISTS phones_source_phone_id_uidx
      ON phones (source_phone_id) WHERE source_phone_id IS NOT NULL;
    CREATE TABLE IF NOT EXISTS phone_specifications (
      phone_slug TEXT NOT NULL REFERENCES phones(slug) ON DELETE CASCADE,
      ordinal INTEGER NOT NULL,
      specification TEXT NOT NULL,
      value TEXT NOT NULL,
      source_url TEXT NOT NULL,
      search_document TSVECTOR GENERATED ALWAYS AS (
        to_tsvector('simple', specification || ' ' || value)
      ) STORED,
      PRIMARY KEY (phone_slug, ordinal)
    );
    CREATE INDEX IF NOT EXISTS phone_specifications_search_gin_idx
      ON phone_specifications USING GIN (search_document);
    CREATE TABLE IF NOT EXISTS launch_review_candidates (
      candidate_id BIGSERIAL PRIMARY KEY,
      model TEXT NOT NULL,
      catalogue_year SMALLINT NOT NULL CHECK (catalogue_year >= 2022),
      launch_date_text TEXT NOT NULL,
      reason TEXT NOT NULL,
      source_url TEXT NOT NULL,
      review_status TEXT NOT NULL DEFAULT 'pending_verification'
    );
    CREATE TABLE IF NOT EXISTS catalog_coverage (
      ordinal INTEGER PRIMARY KEY,
      record_type TEXT NOT NULL CHECK (record_type IN ('summary', 'year', 'note', 'source')),
      subject TEXT NOT NULL,
      detail TEXT,
      year SMALLINT,
      included_models INTEGER,
      catalogue_source TEXT,
      source_models INTEGER
    );
    CREATE TABLE IF NOT EXISTS catalog_import_state (
      dataset_key TEXT PRIMARY KEY,
      checksum TEXT NOT NULL,
      phone_count INTEGER NOT NULL,
      specification_count INTEGER NOT NULL,
      review_candidate_count INTEGER NOT NULL,
      coverage_record_count INTEGER NOT NULL DEFAULT 0,
      imported_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    ALTER TABLE catalog_import_state ADD COLUMN IF NOT EXISTS coverage_record_count INTEGER NOT NULL DEFAULT 0;
    CREATE TABLE IF NOT EXISTS accessories (
      slug TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS phone_accessories (
      phone_slug TEXT NOT NULL REFERENCES phones(slug) ON DELETE CASCADE,
      accessory_slug TEXT NOT NULL REFERENCES accessories(slug) ON DELETE CASCADE,
      PRIMARY KEY (phone_slug, accessory_slug)
    );
  `);

  for (const item of accessoryTypes) {
    await pool.query(
      `INSERT INTO accessories (slug, name, category, description) VALUES ($1, $2, $3, $4)
       ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, category = EXCLUDED.category,
       description = EXCLUDED.description`,
      [item.category.toLowerCase().replaceAll(" ", "-"), item.name, item.category, item.description],
    );
  }

  const imported = await importCatalogDataset(pool, fileURLToPath(new URL("../data/", import.meta.url)));
  app.log.info({
    imported: imported.imported,
    phones: imported.phoneCount,
    specifications: imported.specificationCount,
    reviewCandidates: imported.reviewCandidateCount,
    coverageRecords: imported.coverageRecordCount,
  }, "Catalog dataset ready");
  await pool.query(
    `INSERT INTO phone_accessories (phone_slug, accessory_slug)
     SELECT p.slug, a.slug FROM phones p CROSS JOIN accessories a
     WHERE p.source_phone_id IS NOT NULL
     ON CONFLICT DO NOTHING`,
  );
}

function parseInteger(value: string | undefined, fallback: number): number | undefined {
  if (value === undefined || value === "") return fallback;
  if (!/^\d+$/.test(value)) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : undefined;
}

function parseOptionalInteger(value: string | undefined): number | null | undefined {
  if (value === undefined || value === "") return null;
  if (!/^\d+$/.test(value)) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : undefined;
}

function parseOptionalDate(value: string | undefined): string | null | undefined {
  if (value === undefined || value === "") return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== value) return undefined;
  return value;
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

app.get("/health", async () => {
  await pool.query("SELECT 1");
  return { status: "ok", service: "catalog" };
});

app.get<{
  Querystring: {
    q?: string;
    brand?: string;
    yearFrom?: string;
    yearTo?: string;
    dateFrom?: string;
    dateTo?: string;
    priceMin?: string;
    priceMax?: string;
    ramMin?: string;
    storageMin?: string;
    batteryMin?: string;
    refreshRateMin?: string;
    network5g?: string;
    os?: string;
    hasPhoto?: string;
    hasRearPhoto?: string;
    sort?: string;
    page?: string;
    pageSize?: string;
  };
}>("/phones", async (request, reply) => {
  const page = parseInteger(request.query.page, 1);
  const pageSize = parseInteger(request.query.pageSize, 12);
  const yearFrom = parseInteger(request.query.yearFrom, 2022);
  const yearTo = parseInteger(request.query.yearTo, 9999);
  const dateFrom = parseOptionalDate(request.query.dateFrom);
  const dateTo = parseOptionalDate(request.query.dateTo);
  const priceMin = parseOptionalInteger(request.query.priceMin);
  const priceMax = parseOptionalInteger(request.query.priceMax);
  const ramMin = parseOptionalInteger(request.query.ramMin);
  const storageMin = parseOptionalInteger(request.query.storageMin);
  const batteryMin = parseOptionalInteger(request.query.batteryMin);
  const refreshRateMin = parseOptionalInteger(request.query.refreshRateMin);
  const sort = request.query.sort ?? "newest";
  const os = request.query.os;

  if (page === undefined || page < 1 || page > 100_000) {
    return reply.code(400).send({ error: "page must be an integer between 1 and 100000" });
  }
  if (pageSize === undefined || pageSize < 1 || pageSize > 48) {
    return reply.code(400).send({ error: "pageSize must be an integer between 1 and 48" });
  }
  if (
    yearFrom === undefined || yearTo === undefined ||
    yearFrom < 2022 || yearTo < yearFrom || yearTo > 9999
  ) {
    return reply.code(400).send({ error: "Use valid release years from 2022 through 9999" });
  }
  if (dateFrom === undefined || dateTo === undefined || (dateFrom && dateTo && dateTo < dateFrom)) {
    return reply.code(400).send({ error: "Use valid reveal dates in YYYY-MM-DD format" });
  }
  if (
    priceMin === undefined || priceMax === undefined ||
    (priceMin !== null && priceMax !== null && priceMax < priceMin)
  ) {
    return reply.code(400).send({ error: "Use valid non-negative integer price bounds" });
  }
  if (ramMin === undefined || storageMin === undefined || batteryMin === undefined || refreshRateMin === undefined) {
    return reply.code(400).send({ error: "Use valid integer hardware filter bounds" });
  }
  if (os !== undefined && os !== "" && os !== "android" && os !== "ios") {
    return reply.code(400).send({ error: "os must be android or ios" });
  }
  if (!["newest", "oldest", "price_asc", "price_desc", "name_asc"].includes(sort)) {
    return reply.code(400).send({ error: "Unsupported sort option" });
  }
  if (request.query.q !== undefined && request.query.q.trim().length > 100) {
    return reply.code(400).send({ error: "Search text must be 100 characters or fewer" });
  }

  const values: unknown[] = [yearFrom, yearTo];
  const conditions = ["p.source_phone_id IS NOT NULL", "p.release_year BETWEEN $1 AND $2"];
  if (request.query.brand) {
    values.push(request.query.brand);
    conditions.push(`p.brand = $${values.length}`);
  }
  if (dateFrom) {
    values.push(dateFrom);
    conditions.push(`p.india_launch_date IS NOT NULL AND p.india_launch_date >= $${values.length}::date`);
  }
  if (dateTo) {
    values.push(dateTo);
    conditions.push(`p.india_launch_date IS NOT NULL AND p.india_launch_date <= $${values.length}::date`);
  }
  if (priceMin !== null) {
    values.push(priceMin);
    conditions.push(`p.price_inr IS NOT NULL AND p.price_inr >= $${values.length}`);
  }
  if (priceMax !== null) {
    values.push(priceMax);
    conditions.push(`p.price_inr IS NOT NULL AND p.price_inr <= $${values.length}`);
  }
  if (ramMin !== null) {
    values.push(ramMin);
    conditions.push(
      `EXISTS (SELECT 1 FROM regexp_matches(COALESCE(p.attributes->>'ram', ''), '(\\d+)\\s*GB', 'gi') AS m WHERE m[1]::int >= $${values.length})`,
    );
  }
  if (storageMin !== null) {
    values.push(storageMin);
    conditions.push(
      `EXISTS (SELECT 1 FROM regexp_matches(COALESCE(p.attributes->>'storage', ''), '(\\d+)\\s*(TB|GB)', 'gi') AS m WHERE (CASE WHEN upper(m[2]) = 'TB' THEN m[1]::int * 1024 ELSE m[1]::int END) >= $${values.length})`,
    );
  }
  if (batteryMin !== null) {
    values.push(batteryMin);
    conditions.push(
      `NULLIF(p.attributes->>'battery_capacity_mah', '') ~ '^\\d+$' AND (p.attributes->>'battery_capacity_mah')::int >= $${values.length}`,
    );
  }
  if (refreshRateMin !== null) {
    values.push(refreshRateMin);
    conditions.push(
      `NULLIF(p.attributes->>'refresh_rate_hz', '') ~ '^\\d+$' AND (p.attributes->>'refresh_rate_hz')::int >= $${values.length}`,
    );
  }
  if (request.query.network5g === "true") {
    conditions.push(`p.network_5g_status = 'supported'`);
  }
  if (os === "android") {
    conditions.push(
      `COALESCE(p.attributes->>'operating_system', '') ~* '(android|hyperos|one ui|coloros|originos|oxygenos|realme ui|funtouch|miui)'`,
    );
  } else if (os === "ios") {
    conditions.push(`COALESCE(p.attributes->>'operating_system', '') ILIKE '%iOS%'`);
  }
  if (request.query.hasPhoto === "true") {
    conditions.push(`(NULLIF(p.attributes->>'photo_url', '') IS NOT NULL OR NULLIF(p.attributes->>'rear_photo_url', '') IS NOT NULL)`);
  }
  if (request.query.hasRearPhoto === "true") {
    conditions.push(`NULLIF(p.attributes->>'rear_photo_url', '') IS NOT NULL`);
  }
  if (request.query.q?.trim()) {
    const searchTerm = request.query.q.trim();
    values.push(`%${escapeLikePattern(searchTerm)}%`);
    const partialMatch = values.length;
    values.push(searchTerm);
    const fullTextMatch = values.length;
    conditions.push(`(
      p.brand ILIKE $${partialMatch} ESCAPE '\\' OR p.model ILIKE $${partialMatch} ESCAPE '\\' OR p.summary ILIKE $${partialMatch} ESCAPE '\\'
      OR p.category ILIKE $${partialMatch} ESCAPE '\\' OR p.specs::text ILIKE $${partialMatch} ESCAPE '\\'
      OR p.attributes::text ILIKE $${partialMatch} ESCAPE '\\'
      OR p.search_document @@ plainto_tsquery('simple', $${fullTextMatch})
      OR EXISTS (
        SELECT 1 FROM phone_specifications ps
        WHERE ps.phone_slug = p.slug
          AND ps.search_document @@ plainto_tsquery('simple', $${fullTextMatch})
      )
    )`);
  }

  const orderByMap: Record<string, string> = {
    newest: "COALESCE(p.india_launch_date, make_date(p.release_year, 1, 1)) DESC, p.brand ASC, p.model ASC",
    oldest: "COALESCE(p.india_launch_date, make_date(p.release_year, 12, 31)) ASC, p.brand ASC, p.model ASC",
    price_asc: "p.price_inr ASC NULLS LAST, COALESCE(p.india_launch_date, make_date(p.release_year, 1, 1)) DESC, p.brand ASC",
    price_desc: "p.price_inr DESC NULLS LAST, COALESCE(p.india_launch_date, make_date(p.release_year, 1, 1)) DESC, p.brand ASC",
    name_asc: "p.brand ASC, p.model ASC, p.release_year DESC",
  };

  const where = conditions.join(" AND ");
  const count = await pool.query<{ total: string }>(`SELECT count(*)::text AS total FROM phones p WHERE ${where}`, values);
  values.push(pageSize, (page - 1) * pageSize);
  const result = await pool.query(
    `SELECT p.slug, p.source_phone_id AS "sourcePhoneId", p.brand, p.model,
            p.release_year AS "releaseYear", p.category, p.summary, p.specs, p.color,
            p.manufacturer_url AS "manufacturerUrl", p.price_inr AS "priceInr",
            to_char(p.india_launch_date, 'YYYY-MM-DD') AS "launchDate",
            p.launch_date_evidence AS "launchDateEvidence",
            p.model_scope AS "modelScope",
            p.price_basis AS "priceBasis", p.price_information AS "priceInformation",
            p.market_availability_status AS "marketAvailabilityStatus",
            p.source_name AS "sourceName", p.source_url AS "sourceUrl",
            NULLIF(p.attributes->>'photo_url', '') AS "photoUrl",
            NULLIF(p.attributes->>'rear_photo_url', '') AS "rearPhotoUrl",
            to_char(p.checked_as_of, 'YYYY-MM-DD') AS "checkedAsOf"
     FROM phones p WHERE ${where}
     ORDER BY ${orderByMap[sort]}
     LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values,
  );
  return {
    items: result.rows,
    page,
    pageSize,
    total: Number(count.rows[0]?.total ?? 0),
  };
});

app.get("/brands", async () => {
  const result = await pool.query<{ brand: string }>(
    "SELECT DISTINCT brand FROM phones WHERE source_phone_id IS NOT NULL ORDER BY brand",
  );
  return { items: result.rows.map((row) => row.brand) };
});

app.get("/catalog-info", async () => {
  const result = await pool.query(
    `SELECT ordinal, record_type AS "recordType", subject, detail, year,
            included_models AS "includedModels", catalogue_source AS "catalogueSource",
            source_models AS "sourceModels"
     FROM catalog_coverage ORDER BY ordinal`,
  );
  return { items: result.rows };
});

app.get("/statistics", async () => {
  const stats = await pool.query<{
    totalPhones: string;
    totalBrands: string;
    earliestYear: number | null;
    latestYear: number | null;
    specificationCount: string;
    verifiedRecords: string;
    latestCatalogueUpdate: string | null;
  }>(`
    SELECT
      COUNT(*)::text AS "totalPhones",
      COUNT(DISTINCT brand)::text AS "totalBrands",
      MIN(release_year) AS "earliestYear",
      MAX(release_year) AS "latestYear",
      (SELECT COUNT(*)::text FROM phone_specifications) AS "specificationCount",
      COUNT(*) FILTER (
        WHERE checked_as_of IS NOT NULL
          AND source_url IS NOT NULL
          AND manufacturer_url IS NOT NULL
      )::text AS "verifiedRecords",
      to_char(MAX(updated_at), 'YYYY-MM-DD') AS "latestCatalogueUpdate"
    FROM phones
    WHERE source_phone_id IS NOT NULL
  `);
  const row = stats.rows[0];
  return {
    totalPhones: Number(row?.totalPhones ?? 0),
    totalBrands: Number(row?.totalBrands ?? 0),
    earliestYear: row?.earliestYear ?? null,
    latestYear: row?.latestYear ?? null,
    specificationCount: Number(row?.specificationCount ?? 0),
    verifiedRecords: Number(row?.verifiedRecords ?? 0),
    latestCatalogueUpdate: row?.latestCatalogueUpdate ?? null,
  };
});

app.get<{
  Querystring: { page?: string; pageSize?: string };
}>("/launch-review", async (request, reply) => {
  const page = parseInteger(request.query.page, 1);
  const pageSize = parseInteger(request.query.pageSize, 25);
  if (page === undefined || page < 1 || page > 1000) {
    return reply.code(400).send({ error: "page must be an integer between 1 and 1000" });
  }
  if (pageSize === undefined || pageSize < 1 || pageSize > 100) {
    return reply.code(400).send({ error: "pageSize must be an integer between 1 and 100" });
  }
  const count = await pool.query<{ total: string }>(
    "SELECT count(*)::text AS total FROM launch_review_candidates",
  );
  const result = await pool.query(
    `SELECT model, catalogue_year AS "catalogueYear", launch_date_text AS "launchDateText",
            reason, source_url AS "sourceUrl", review_status AS "reviewStatus"
     FROM launch_review_candidates ORDER BY catalogue_year DESC, model ASC, candidate_id ASC
     LIMIT $1 OFFSET $2`,
    [pageSize, (page - 1) * pageSize],
  );
  return { items: result.rows, page, pageSize, total: Number(count.rows[0]?.total ?? 0) };
});

const phoneDetailSelect = `
  SELECT p.slug, p.source_phone_id AS "sourcePhoneId", p.brand, p.model,
         p.release_year AS "releaseYear", p.category, p.summary, p.specs, p.color,
         p.manufacturer_url AS "manufacturerUrl", p.price_inr AS "priceInr",
         p.price_basis AS "priceBasis", p.price_information AS "priceInformation",
         p.market_availability_status AS "marketAvailabilityStatus",
         p.source_name AS "sourceName", p.source_url AS "sourceUrl",
         NULLIF(p.attributes->>'photo_url', '') AS "photoUrl",
         NULLIF(p.attributes->>'rear_photo_url', '') AS "rearPhotoUrl",
         to_char(p.checked_as_of, 'YYYY-MM-DD') AS "checkedAsOf",
         to_char(p.india_launch_date, 'YYYY-MM-DD') AS "launchDate",
         p.launch_date_evidence AS "launchDateEvidence",
         p.model_scope AS "modelScope", p.attributes,
         COALESCE((
           SELECT json_agg(json_build_object(
             'label', ps.specification, 'value', ps.value, 'sourceUrl', ps.source_url
           ) ORDER BY ps.ordinal)
           FROM phone_specifications ps WHERE ps.phone_slug = p.slug
         ), '[]'::json) AS "detailedSpecifications",
         COALESCE(json_agg(json_build_object(
           'slug', a.slug, 'name', a.name, 'category', a.category, 'description', a.description
         ) ORDER BY a.category, a.slug) FILTER (WHERE a.slug IS NOT NULL), '[]'::json) AS accessories
  FROM phones p
  LEFT JOIN phone_accessories pa ON pa.phone_slug = p.slug
  LEFT JOIN accessories a ON a.slug = pa.accessory_slug`;

app.get<{ Querystring: { slugs?: string } }>("/compare", async (request, reply) => {
  const raw = request.query.slugs ?? "";
  const slugs = Array.from(new Set(raw.split(",").map((s) => s.trim()).filter(Boolean)));
  if (slugs.length === 0 || slugs.length > 4) {
    return reply.code(400).send({ error: "Provide between 1 and 4 phone slugs to compare" });
  }
  const result = await pool.query<{ slug: string } & Record<string, unknown>>(
    `${phoneDetailSelect}
     WHERE p.slug = ANY($1::text[]) AND p.source_phone_id IS NOT NULL
     GROUP BY p.slug`,
    [slugs],
  );
  const bySlug = new Map(result.rows.map((row) => [row.slug, row]));
  const ordered = slugs.map((slug) => bySlug.get(slug)).filter(Boolean);
  return { items: ordered };
});

app.get<{ Params: { slug: string } }>("/phones/:slug", async (request, reply) => {
  const result = await pool.query(
    `${phoneDetailSelect}
     WHERE p.slug = $1 AND p.source_phone_id IS NOT NULL GROUP BY p.slug`,
    [request.params.slug],
  );
  if (!result.rowCount) return reply.code(404).send({ error: "Phone not found" });
  return result.rows[0];
});

app.addHook("onClose", async () => pool.end());

await initializeDatabase();
await app.listen({ host: "0.0.0.0", port: Number(process.env.PORT ?? 4001) });
