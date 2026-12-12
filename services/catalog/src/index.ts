import { timingSafeEqual } from "node:crypto";
import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import { Pool } from "pg";
import { fileURLToPath } from "node:url";
import { accessoryTypes, evaluateAccessoryCompatibility } from "./seed.js";
import { importCatalogDataset } from "./import-data.js";
import {
  calculateMatch,
  parseNaturalLanguageQuery,
  profileWeights,
  scorePhoneFactors,
  type ScorablePhone,
  type UsageProfile,
} from "./recommendations.js";

const app = Fastify({ logger: true });
const pool = process.env.DATABASE_URL
  ? new Pool({ connectionString: process.env.DATABASE_URL })
  : new Pool();

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function validateAdminKey(provided: unknown): boolean {
  const configured = process.env.ADMIN_API_KEY?.trim();
  if (!configured) return false;
  if (typeof provided !== "string") return false;
  return safeEqual(provided, configured);
}

const ADMIN_ROLES = new Set(["administrator", "editor", "moderator"]);

function hasValidInternalTrust(request: FastifyRequest): boolean {
  const internalSecret = process.env.INTERNAL_SERVICE_SECRET?.trim();
  if (!internalSecret) return true;
  const provided = request.headers["x-internal-secret"];
  return typeof provided === "string" && safeEqual(provided, internalSecret);
}

function isAuthorizedAdmin(request: FastifyRequest, allowedRoles = ADMIN_ROLES): boolean {
  if (validateAdminKey(request.headers["x-admin-key"])) return true;
  if (!hasValidInternalTrust(request)) return false;
  const role = request.headers["x-user-role"];
  const userId = request.headers["x-user-id"];
  return typeof userId === "string" && userId.length > 0 && typeof role === "string" && allowedRoles.has(role);
}

function requireAdmin(
  request: FastifyRequest,
  reply: FastifyReply,
  allowedRoles = ADMIN_ROLES,
): boolean {
  if (!isAuthorizedAdmin(request, allowedRoles)) {
    reply.code(403).send({ error: "Administrator authorization required" });
    return false;
  }
  reply.header("Cache-Control", "no-store");
  return true;
}

async function logAdminAction(
  request: FastifyRequest,
  action: string,
  targetType: string,
  targetId: string,
  details: Record<string, unknown> = {},
): Promise<void> {
  const actorUserId = typeof request.headers["x-user-id"] === "string" ? request.headers["x-user-id"] : null;
  const actorEmail = typeof request.headers["x-user-email"] === "string" ? request.headers["x-user-email"] : "api-key";
  const actorRole = typeof request.headers["x-user-role"] === "string" ? request.headers["x-user-role"] : "administrator";
  await pool.query(
    `INSERT INTO admin_audit_log (actor_user_id, actor_email, actor_role, action, target_type, target_id, details)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
    [actorUserId, actorEmail, actorRole, action, targetType, targetId, JSON.stringify(details)],
  );
}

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
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS price_type TEXT NOT NULL DEFAULT 'unknown'
      CHECK (price_type IN ('official_launch', 'historical_catalogue', 'current_retailer', 'manufacturer_retail', 'discounted', 'refurbished', 'unknown'));
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS lifecycle_status TEXT NOT NULL DEFAULT 'unknown'
      CHECK (lifecycle_status IN ('rumored', 'announced', 'upcoming', 'launched', 'discontinued', 'unknown'));
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS retail_availability TEXT NOT NULL DEFAULT 'unknown'
      CHECK (retail_availability IN ('in_stock', 'out_of_stock', 'preorder', 'unknown'));
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS ram_max_gb INTEGER;
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS storage_max_gb INTEGER;
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS battery_mah INTEGER;
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS refresh_rate_hz INTEGER;
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS display_inches NUMERIC(4,2);
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS wired_charging_w INTEGER;
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS weight_g NUMERIC(6,2);
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS catalog_active BOOLEAN NOT NULL DEFAULT TRUE;
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS last_imported_at TIMESTAMPTZ;
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS nfc_status TEXT NOT NULL DEFAULT 'unknown'
      CHECK (nfc_status IN ('supported', 'not_supported', 'unknown'));
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS esim_status TEXT NOT NULL DEFAULT 'unknown'
      CHECK (esim_status IN ('supported', 'not_supported', 'unknown'));
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS wireless_charging_status TEXT NOT NULL DEFAULT 'unknown'
      CHECK (wireless_charging_status IN ('supported', 'not_supported', 'unknown'));
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS reverse_charging_status TEXT NOT NULL DEFAULT 'unknown'
      CHECK (reverse_charging_status IN ('supported', 'not_supported', 'unknown'));
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS headphone_jack_status TEXT NOT NULL DEFAULT 'unknown'
      CHECK (headphone_jack_status IN ('supported', 'not_supported', 'unknown'));
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS expandable_storage_status TEXT NOT NULL DEFAULT 'unknown'
      CHECK (expandable_storage_status IN ('supported', 'not_supported', 'unknown'));
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS ois_status TEXT NOT NULL DEFAULT 'unknown'
      CHECK (ois_status IN ('supported', 'not_supported', 'unknown'));
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS water_resistance_status TEXT NOT NULL DEFAULT 'unknown'
      CHECK (water_resistance_status IN ('supported', 'not_supported', 'unknown'));
    ALTER TABLE phones ADD COLUMN IF NOT EXISTS search_document TSVECTOR GENERATED ALWAYS AS (
      to_tsvector('simple', brand || ' ' || model || ' ' || category || ' ' || summary || ' ' || specs::text)
    ) STORED;
    CREATE EXTENSION IF NOT EXISTS pg_trgm;
    CREATE INDEX IF NOT EXISTS phones_brand_year_idx ON phones (brand, release_year DESC);
    CREATE INDEX IF NOT EXISTS phones_search_document_gin_idx ON phones USING GIN (search_document);
    CREATE INDEX IF NOT EXISTS phones_model_trgm_idx ON phones USING GIN (model gin_trgm_ops);
    CREATE INDEX IF NOT EXISTS phones_brand_trgm_idx ON phones USING GIN (brand gin_trgm_ops);
    CREATE INDEX IF NOT EXISTS phones_combined_name_idx ON phones USING GIN ((brand || ' ' || model) gin_trgm_ops);
    CREATE INDEX IF NOT EXISTS phones_5g_status_idx ON phones (network_5g_status);
    CREATE INDEX IF NOT EXISTS phones_price_type_idx ON phones (price_type);
    CREATE INDEX IF NOT EXISTS phones_lifecycle_idx ON phones (lifecycle_status);
    CREATE INDEX IF NOT EXISTS phones_ram_idx ON phones (ram_max_gb);
    CREATE INDEX IF NOT EXISTS phones_storage_idx ON phones (storage_max_gb);
    CREATE INDEX IF NOT EXISTS phones_battery_idx ON phones (battery_mah);
    CREATE INDEX IF NOT EXISTS phones_refresh_rate_idx ON phones (refresh_rate_hz);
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
    CREATE TABLE IF NOT EXISTS search_queries (
      query TEXT PRIMARY KEY,
      search_count INTEGER NOT NULL DEFAULT 1,
      last_searched_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS phone_reviews (
      id BIGSERIAL PRIMARY KEY,
      phone_slug TEXT NOT NULL REFERENCES phones(slug) ON DELETE CASCADE,
      author_label TEXT NOT NULL,
      verified_purchase BOOLEAN NOT NULL DEFAULT false,
      ownership_duration TEXT,
      overall SMALLINT NOT NULL CHECK (overall BETWEEN 1 AND 5),
      camera SMALLINT NOT NULL CHECK (camera BETWEEN 1 AND 5),
      battery SMALLINT NOT NULL CHECK (battery BETWEEN 1 AND 5),
      performance SMALLINT NOT NULL CHECK (performance BETWEEN 1 AND 5),
      display SMALLINT NOT NULL CHECK (display BETWEEN 1 AND 5),
      software SMALLINT NOT NULL CHECK (software BETWEEN 1 AND 5),
      value_rating SMALLINT NOT NULL CHECK (value_rating BETWEEN 1 AND 5),
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      helpful_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'pending', 'rejected')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS phone_reviews_slug_idx ON phone_reviews (phone_slug, created_at DESC);
    CREATE TABLE IF NOT EXISTS correction_reports (
      id BIGSERIAL PRIMARY KEY,
      phone_slug TEXT NOT NULL REFERENCES phones(slug) ON DELETE CASCADE,
      field_name TEXT NOT NULL,
      reported_issue TEXT NOT NULL,
      suggested_value TEXT,
      source_url TEXT,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dismissed')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS specification_verifications (
      id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      phone_slug TEXT NOT NULL REFERENCES phones(slug) ON DELETE CASCADE,
      field_name TEXT NOT NULL,
      verification_status TEXT NOT NULL
        CHECK (verification_status IN (
          'officially_verified',
          'independently_verified',
          'multiple_sources',
          'source_reported',
          'conflicting',
          'unverified'
        )),
      evidence_url TEXT,
      verified_at TIMESTAMPTZ,
      verification_notes TEXT,
      verified_value TEXT,
      value_hash TEXT,
      requires_review BOOLEAN NOT NULL DEFAULT FALSE,
      UNIQUE (phone_slug, field_name)
    );
    ALTER TABLE specification_verifications ADD COLUMN IF NOT EXISTS verified_value TEXT;
    ALTER TABLE specification_verifications ADD COLUMN IF NOT EXISTS value_hash TEXT;
    ALTER TABLE specification_verifications ADD COLUMN IF NOT EXISTS requires_review BOOLEAN NOT NULL DEFAULT FALSE;
    CREATE TABLE IF NOT EXISTS specification_verification_history (
      id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      phone_slug TEXT NOT NULL REFERENCES phones(slug) ON DELETE CASCADE,
      field_name TEXT NOT NULL,
      previous_status TEXT,
      previous_value TEXT,
      evidence_url TEXT,
      changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS admin_audit_log (
      id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      actor_user_id TEXT,
      actor_email TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      details JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS phone_variants (
      id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      phone_slug TEXT NOT NULL REFERENCES phones(slug) ON DELETE CASCADE,
      variant_key TEXT NOT NULL,
      region TEXT NOT NULL DEFAULT 'IN' CHECK (region IN ('IN', 'GLOBAL')),
      ram_gb INTEGER,
      storage_gb INTEGER,
      color_name TEXT,
      color_hex TEXT,
      model_number TEXT,
      price_inr INTEGER,
      price_type TEXT NOT NULL DEFAULT 'unknown',
      availability TEXT NOT NULL DEFAULT 'unknown',
      evidence_url TEXT,
      verification_status TEXT NOT NULL DEFAULT 'unverified',
      configuration_verified BOOLEAN NOT NULL DEFAULT FALSE,
      price_variant_verified BOOLEAN NOT NULL DEFAULT FALSE,
      UNIQUE (phone_slug, variant_key)
    );
    ALTER TABLE phone_variants ADD COLUMN IF NOT EXISTS evidence_url TEXT;
    ALTER TABLE phone_variants ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'unverified';
    ALTER TABLE phone_variants ADD COLUMN IF NOT EXISTS configuration_verified BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE phone_variants ADD COLUMN IF NOT EXISTS price_variant_verified BOOLEAN NOT NULL DEFAULT FALSE;
    CREATE INDEX IF NOT EXISTS phone_variants_slug_idx ON phone_variants (phone_slug);
    CREATE TABLE IF NOT EXISTS phone_software_support (
      phone_slug TEXT PRIMARY KEY REFERENCES phones(slug) ON DELETE CASCADE,
      launch_os TEXT,
      promised_os_upgrades INTEGER,
      security_support_until DATE,
      latest_documented_os TEXT,
      latest_documented_patch DATE,
      source_url TEXT,
      verified_at TIMESTAMPTZ,
      notes TEXT
    );
    CREATE TABLE IF NOT EXISTS accessory_products (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      slug TEXT NOT NULL UNIQUE,
      brand TEXT NOT NULL,
      product_name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT,
      manufacturer_url TEXT,
      image_url TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS accessory_product_compatibility (
      accessory_id UUID NOT NULL REFERENCES accessory_products(id) ON DELETE CASCADE,
      phone_slug TEXT NOT NULL REFERENCES phones(slug) ON DELETE CASCADE,
      variant_key TEXT NOT NULL DEFAULT '',
      compatibility_status TEXT NOT NULL
        CHECK (compatibility_status IN (
          'manufacturer_verified',
          'independently_verified',
          'protocol_compatible',
          'potentially_compatible',
          'incompatible',
          'unknown'
        )),
      evidence_url TEXT,
      verification_notes TEXT,
      verified_at TIMESTAMPTZ,
      PRIMARY KEY (accessory_id, phone_slug, variant_key)
    );
    ALTER TABLE phone_reviews ADD COLUMN IF NOT EXISTS author_user_id TEXT;
    ALTER TABLE phone_reviews ALTER COLUMN status SET DEFAULT 'pending';
  `);

  for (const item of accessoryTypes) {
    await pool.query(
      `INSERT INTO accessories (slug, name, category, description) VALUES ($1, $2, $3, $4)
       ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, category = EXCLUDED.category,
       description = EXCLUDED.description`,
      [item.slug, item.name, item.category, item.description],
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
    brands?: string;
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
    wiredChargingMin?: string;
    network5g?: string;
    os?: string;
    nfc?: string;
    esim?: string;
    headphoneJack?: string;
    wirelessCharging?: string;
    reverseCharging?: string;
    expandableStorage?: string;
    ois?: string;
    withoutNfc?: string;
    withoutEsim?: string;
    withoutHeadphoneJack?: string;
    withoutWirelessCharging?: string;
    withoutCurvedDisplay?: string;
    includeArchived?: string;
    compact?: string;
    displayTech?: string;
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
  const wiredChargingMin = parseOptionalInteger(request.query.wiredChargingMin);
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
  if (
    ramMin === undefined || storageMin === undefined || batteryMin === undefined ||
    refreshRateMin === undefined || wiredChargingMin === undefined
  ) {
    return reply.code(400).send({ error: "Use valid integer hardware filter bounds" });
  }
  if (os !== undefined && os !== "" && os !== "android" && os !== "ios") {
    return reply.code(400).send({ error: "os must be android or ios" });
  }
  if (!["newest", "oldest", "price_asc", "price_desc", "name_asc", "relevance"].includes(sort)) {
    return reply.code(400).send({ error: "Unsupported sort option" });
  }
  if (request.query.q !== undefined && request.query.q.trim().length > 100) {
    return reply.code(400).send({ error: "Search text must be 100 characters or fewer" });
  }

  const values: unknown[] = [yearFrom, yearTo];
  const conditions = ["p.source_phone_id IS NOT NULL", "p.release_year BETWEEN $1 AND $2"];
  if (request.query.includeArchived !== "true") {
    conditions.push("p.catalog_active = TRUE");
  }
  const brandList = [
    ...(request.query.brand ? [request.query.brand] : []),
    ...(request.query.brands ? request.query.brands.split(",").map((b) => b.trim()).filter(Boolean) : []),
  ];
  if (brandList.length === 1) {
    values.push(brandList[0]);
    conditions.push(`p.brand = $${values.length}`);
  } else if (brandList.length > 1) {
    values.push(brandList);
    conditions.push(`p.brand = ANY($${values.length}::text[])`);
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
    conditions.push(`p.ram_max_gb IS NOT NULL AND p.ram_max_gb >= $${values.length}`);
  }
  if (storageMin !== null) {
    values.push(storageMin);
    conditions.push(`p.storage_max_gb IS NOT NULL AND p.storage_max_gb >= $${values.length}`);
  }
  if (batteryMin !== null) {
    values.push(batteryMin);
    conditions.push(`p.battery_mah IS NOT NULL AND p.battery_mah >= $${values.length}`);
  }
  if (refreshRateMin !== null) {
    values.push(refreshRateMin);
    conditions.push(`p.refresh_rate_hz IS NOT NULL AND p.refresh_rate_hz >= $${values.length}`);
  }
  if (wiredChargingMin !== null) {
    values.push(wiredChargingMin);
    conditions.push(`p.wired_charging_w IS NOT NULL AND p.wired_charging_w >= $${values.length}`);
  }
  if (request.query.network5g === "true") {
    conditions.push(`p.network_5g_status = 'supported'`);
  }
  if (request.query.nfc === "true") {
    conditions.push(`p.nfc_status = 'supported'`);
  }
  if (request.query.esim === "true") {
    conditions.push(`p.esim_status = 'supported'`);
  }
  if (request.query.headphoneJack === "true") {
    conditions.push(`p.headphone_jack_status = 'supported'`);
  }
  if (request.query.wirelessCharging === "true") {
    conditions.push(`p.wireless_charging_status = 'supported'`);
  }
  if (request.query.reverseCharging === "true") {
    conditions.push(`p.reverse_charging_status = 'supported'`);
  }
  if (request.query.expandableStorage === "true") {
    conditions.push(`p.expandable_storage_status = 'supported'`);
  }
  if (request.query.ois === "true") {
    conditions.push(`p.ois_status = 'supported'`);
  }
  if (request.query.withoutNfc === "true") {
    conditions.push(`p.nfc_status = 'not_supported'`);
  }
  if (request.query.withoutEsim === "true") {
    conditions.push(`p.esim_status = 'not_supported'`);
  }
  if (request.query.withoutHeadphoneJack === "true") {
    conditions.push(`p.headphone_jack_status = 'not_supported'`);
  }
  if (request.query.withoutWirelessCharging === "true") {
    conditions.push(`p.wireless_charging_status = 'not_supported'`);
  }
  if (request.query.withoutCurvedDisplay === "true") {
    conditions.push(`COALESCE(p.attributes->>'display_type', '') <> '' AND COALESCE(p.attributes->>'display_type', '') !~* 'curved|edge'`);
  }
  if (request.query.compact === "true") {
    conditions.push(`p.display_inches IS NOT NULL AND p.display_inches <= 6.35`);
  }
  if (request.query.displayTech === "amoled") {
    conditions.push(`COALESCE(p.attributes->>'display_type', '') ~* '(amoled|oled|ltpo)'`);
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
  let relevanceOrder = "COALESCE(p.india_launch_date, make_date(p.release_year, 1, 1)) DESC, p.brand ASC, p.model ASC, p.slug ASC";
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
      OR (p.brand || ' ' || p.model) % $${fullTextMatch}
      OR EXISTS (
        SELECT 1 FROM phone_specifications ps
        WHERE ps.phone_slug = p.slug
          AND ps.search_document @@ plainto_tsquery('simple', $${fullTextMatch})
      )
    )`);
    relevanceOrder = `CASE WHEN LOWER(p.brand || ' ' || p.model) = LOWER($${fullTextMatch}) THEN 100 WHEN LOWER(p.model) = LOWER($${fullTextMatch}) THEN 90 ELSE 50 * GREATEST(similarity(p.model, $${fullTextMatch}), similarity(p.brand || ' ' || p.model, $${fullTextMatch})) END DESC, p.release_year DESC, p.slug ASC`;
  }

  const orderByMap: Record<string, string> = {
    newest: "COALESCE(p.india_launch_date, make_date(p.release_year, 1, 1)) DESC, p.brand ASC, p.model ASC, p.slug ASC",
    oldest: "COALESCE(p.india_launch_date, make_date(p.release_year, 12, 31)) ASC, p.brand ASC, p.model ASC, p.slug ASC",
    price_asc: "p.price_inr ASC NULLS LAST, COALESCE(p.india_launch_date, make_date(p.release_year, 1, 1)) DESC, p.brand ASC, p.slug ASC",
    price_desc: "p.price_inr DESC NULLS LAST, COALESCE(p.india_launch_date, make_date(p.release_year, 1, 1)) DESC, p.brand ASC, p.slug ASC",
    name_asc: "p.brand ASC, p.model ASC, p.release_year DESC, p.slug ASC",
    relevance: relevanceOrder,
  };

  const where = conditions.join(" AND ");
  const count = await pool.query<{ total: string }>(`SELECT count(*)::text AS total FROM phones p WHERE ${where}`, values);
  values.push(pageSize, (page - 1) * pageSize);
  const result = await pool.query(
    `SELECT p.slug, p.source_phone_id AS "sourcePhoneId", p.brand, p.model,
            p.release_year AS "releaseYear", p.category, p.summary, p.specs, p.color,
            p.manufacturer_url AS "manufacturerUrl", p.price_inr AS "priceInr",
            p.price_type AS "priceType",
            to_char(p.india_launch_date, 'YYYY-MM-DD') AS "launchDate",
            p.launch_date_evidence AS "launchDateEvidence",
            p.model_scope AS "modelScope",
            p.price_basis AS "priceBasis", p.price_information AS "priceInformation",
            p.market_availability_status AS "marketAvailabilityStatus",
            p.lifecycle_status AS "lifecycleStatus",
            p.retail_availability AS "retailAvailability",
            json_build_object(
              'network5gStatus', p.network_5g_status,
              'ramMaxGb', p.ram_max_gb,
              'storageMaxGb', p.storage_max_gb,
              'batteryMah', p.battery_mah,
              'refreshRateHz', p.refresh_rate_hz,
              'displayInches', p.display_inches::float8,
              'wiredChargingW', p.wired_charging_w,
              'weightG', p.weight_g::float8
            ) AS normalized,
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
  const [stats, sources] = await Promise.all([
    pool.query<{
      totalPhones: string;
      totalBrands: string;
      earliestYear: number | null;
      latestYear: number | null;
      specificationCount: string;
      verifiedRecords: string;
      verifiedSpecificationsCount: string;
      reviewCandidatesCount: string;
      phonesWithPhoto: string;
      phonesWithInrPrice: string;
      phones5gSupported: string;
      latestCatalogueUpdate: string | null;
    }>(`
      SELECT
        COUNT(*)::text AS "totalPhones",
        COUNT(DISTINCT brand)::text AS "totalBrands",
        MIN(release_year) AS "earliestYear",
        MAX(release_year) AS "latestYear",
        (SELECT COUNT(*)::text FROM phone_specifications) AS "specificationCount",
        (SELECT COUNT(DISTINCT phone_slug)::text
         FROM specification_verifications
         WHERE verification_status IN ('officially_verified', 'independently_verified', 'multiple_sources')) AS "verifiedRecords",
        (SELECT COUNT(*)::text
         FROM specification_verifications
         WHERE verification_status IN ('officially_verified', 'independently_verified', 'multiple_sources')) AS "verifiedSpecificationsCount",
        (SELECT COUNT(*)::text FROM launch_review_candidates) AS "reviewCandidatesCount",
        COUNT(*) FILTER (
          WHERE NULLIF(attributes->>'photo_url', '') IS NOT NULL
             OR NULLIF(attributes->>'rear_photo_url', '') IS NOT NULL
        )::text AS "phonesWithPhoto",
        COUNT(*) FILTER (WHERE price_inr IS NOT NULL)::text AS "phonesWithInrPrice",
        COUNT(*) FILTER (WHERE network_5g_status = 'supported')::text AS "phones5gSupported",
        to_char(MAX(updated_at), 'YYYY-MM-DD') AS "latestCatalogueUpdate"
      FROM phones
      WHERE source_phone_id IS NOT NULL
    `),
    pool.query<{ sourceName: string; count: string }>(`
      SELECT COALESCE(source_name, 'Unknown') AS "sourceName", COUNT(*)::text AS count
      FROM phones
      WHERE source_phone_id IS NOT NULL
      GROUP BY COALESCE(source_name, 'Unknown')
      ORDER BY COUNT(*) DESC
    `),
  ]);
  const row = stats.rows[0];
  const listed5gCount = Number(row?.phones5gSupported ?? 0);
  return {
    totalPhones: Number(row?.totalPhones ?? 0),
    totalBrands: Number(row?.totalBrands ?? 0),
    earliestYear: row?.earliestYear ?? null,
    latestYear: row?.latestYear ?? null,
    specificationCount: Number(row?.specificationCount ?? 0),
    verifiedRecords: Number(row?.verifiedRecords ?? 0),
    verifiedSpecificationsCount: Number(row?.verifiedSpecificationsCount ?? 0),
    reviewCandidatesCount: Number(row?.reviewCandidatesCount ?? 0),
    phonesWithPhoto: Number(row?.phonesWithPhoto ?? 0),
    phonesWithInrPrice: Number(row?.phonesWithInrPrice ?? 0),
    phones5gSupported: listed5gCount,
    listed5gCount,
    latestCatalogueUpdate: row?.latestCatalogueUpdate ?? null,
    sources: sources.rows.map((s) => ({ sourceName: s.sourceName, count: Number(s.count) })),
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
         p.price_type AS "priceType",
         p.price_basis AS "priceBasis", p.price_information AS "priceInformation",
         p.market_availability_status AS "marketAvailabilityStatus",
         p.lifecycle_status AS "lifecycleStatus",
         p.retail_availability AS "retailAvailability",
         json_build_object(
           'network5gStatus', p.network_5g_status,
           'nfcStatus', p.nfc_status,
           'esimStatus', p.esim_status,
           'wirelessChargingStatus', p.wireless_charging_status,
           'reverseChargingStatus', p.reverse_charging_status,
           'headphoneJackStatus', p.headphone_jack_status,
           'expandableStorageStatus', p.expandable_storage_status,
           'oisStatus', p.ois_status,
           'waterResistanceStatus', p.water_resistance_status,
           'ramMaxGb', p.ram_max_gb,
           'storageMaxGb', p.storage_max_gb,
           'batteryMah', p.battery_mah,
           'refreshRateHz', p.refresh_rate_hz,
           'displayInches', p.display_inches::float8,
           'wiredChargingW', p.wired_charging_w,
           'weightG', p.weight_g::float8
         ) AS normalized,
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
  const [result, verifications, variants] = await Promise.all([
    pool.query(
      `${phoneDetailSelect}
       WHERE p.slug = $1 AND p.source_phone_id IS NOT NULL GROUP BY p.slug`,
      [request.params.slug],
    ),
    pool.query(
      `SELECT field_name AS "fieldName", verification_status AS "verificationStatus",
              evidence_url AS "evidenceUrl", to_char(verified_at, 'YYYY-MM-DD') AS "verifiedAt",
              verification_notes AS "verificationNotes"
       FROM specification_verifications
       WHERE phone_slug = $1
       ORDER BY field_name ASC`,
      [request.params.slug],
    ),
    pool.query(
      `SELECT id, phone_slug AS "phoneSlug", variant_key AS "variantKey", region,
              ram_gb AS "ramGb", storage_gb AS "storageGb", color_name AS "colorName",
              color_hex AS "colorHex", model_number AS "modelNumber",
              price_inr AS "priceInr", price_type AS "priceType", availability
       FROM phone_variants
       WHERE phone_slug = $1
       ORDER BY ram_gb ASC NULLS LAST, storage_gb ASC NULLS LAST, variant_key ASC`,
      [request.params.slug],
    ),
  ]);
  if (!result.rowCount) return reply.code(404).send({ error: "Phone not found" });
  return { ...result.rows[0], verifications: verifications.rows, variants: variants.rows };
});

app.addHook("onClose", async () => pool.end());

// Trigram autocomplete & natural-language query parsing
app.get<{ Querystring: { q?: string } }>("/search/suggest", async (request) => {
  const q = request.query.q?.trim() ?? "";
  if (q.length < 2) {
    const popular = await pool.query<{ query: string; searchCount: number }>(
      "SELECT query, search_count AS \"searchCount\" FROM search_queries ORDER BY search_count DESC, last_searched_at DESC LIMIT 6",
    );
    return { suggestions: [], popular: popular.rows, parsed: {} };
  }

  pool.query(
    `INSERT INTO search_queries (query, search_count, last_searched_at)
     VALUES ($1, 1, now())
     ON CONFLICT (query) DO UPDATE SET search_count = search_queries.search_count + 1, last_searched_at = now()`,
    [q.toLowerCase()],
  ).catch(() => undefined);

  const brandRows = await pool.query<{ brand: string }>("SELECT DISTINCT brand FROM phones WHERE source_phone_id IS NOT NULL");
  const parsed = parseNaturalLanguageQuery(q, brandRows.rows.map((r) => r.brand));

  const term = parsed.q || q;
  const suggestions = await pool.query(
    `SELECT p.slug, p.brand, p.model, p.release_year AS "releaseYear",
            p.price_inr AS "priceInr", p.price_information AS "priceInformation",
            NULLIF(p.attributes->>'photo_url', '') AS "photoUrl",
            GREATEST(similarity(p.model, $1), similarity(p.brand || ' ' || p.model, $1)) AS relevance
     FROM phones p
     WHERE p.source_phone_id IS NOT NULL
       AND (
         p.model ILIKE '%' || $1 || '%'
         OR (p.brand || ' ' || p.model) ILIKE '%' || $1 || '%'
         OR p.brand % $1
         OR p.model % $1
         OR (p.brand || ' ' || p.model) % $1
       )
     ORDER BY GREATEST(similarity(p.brand, $1), similarity(p.model, $1), similarity(p.brand || ' ' || p.model, $1)) DESC, p.release_year DESC, p.model ASC
     LIMIT 8`,
    [term],
  );
  return { suggestions: suggestions.rows, popular: [], parsed };
});

app.get<{ Params: { slug: string } }>("/phones/:slug/similar", async (request, reply) => {
  const base = await pool.query<{
    brand: string;
    releaseYear: number;
    priceInr: number | null;
    os: string;
  }>(
    `SELECT brand, release_year AS "releaseYear", price_inr AS "priceInr",
            COALESCE(attributes->>'operating_system', '') AS os
     FROM phones WHERE slug = $1 AND source_phone_id IS NOT NULL`,
    [request.params.slug],
  );
  if (!base.rowCount) return reply.code(404).send({ error: "Phone not found" });
  const target = base.rows[0]!;
  const isIos = /ios/i.test(target.os);

  const similar = await pool.query(
    `SELECT p.slug, p.source_phone_id AS "sourcePhoneId", p.brand, p.model,
            p.release_year AS "releaseYear", p.category, p.summary, p.specs, p.color,
            p.manufacturer_url AS "manufacturerUrl", p.price_inr AS "priceInr",
            p.price_type AS "priceType",
            to_char(p.india_launch_date, 'YYYY-MM-DD') AS "launchDate",
            p.launch_date_evidence AS "launchDateEvidence", p.model_scope AS "modelScope",
            p.price_basis AS "priceBasis", p.price_information AS "priceInformation",
            p.market_availability_status AS "marketAvailabilityStatus",
            p.lifecycle_status AS "lifecycleStatus", p.retail_availability AS "retailAvailability",
            json_build_object(
              'network5gStatus', p.network_5g_status, 'ramMaxGb', p.ram_max_gb,
              'storageMaxGb', p.storage_max_gb, 'batteryMah', p.battery_mah,
              'refreshRateHz', p.refresh_rate_hz, 'displayInches', p.display_inches::float8,
              'wiredChargingW', p.wired_charging_w, 'weightG', p.weight_g::float8
            ) AS normalized,
            p.source_name AS "sourceName", p.source_url AS "sourceUrl",
            NULLIF(p.attributes->>'photo_url', '') AS "photoUrl",
            NULLIF(p.attributes->>'rear_photo_url', '') AS "rearPhotoUrl",
            to_char(p.checked_as_of, 'YYYY-MM-DD') AS "checkedAsOf"
     FROM phones p
     WHERE p.source_phone_id IS NOT NULL
       AND p.slug <> $1
       AND ($2::boolean = (COALESCE(p.attributes->>'operating_system', '') ~* 'ios'))
       AND (
         $3::int IS NULL
         OR p.price_inr IS NULL
         OR ABS(p.price_inr - $3::int) <= GREATEST(5000, ($3::int * 0.3)::int)
       )
     ORDER BY
       CASE WHEN p.price_inr IS NOT NULL AND $3::int IS NOT NULL THEN ABS(p.price_inr - $3::int) ELSE 999999 END ASC,
       ABS(p.release_year - $4::int) ASC,
       p.release_year DESC
     LIMIT 4`,
    [request.params.slug, isIos, target.priceInr, target.releaseYear],
  );
  return { items: similar.rows };
});

app.get<{
  Querystring: {
    budgetMax?: string;
    os?: string;
    usage?: string;
    brand?: string;
    compact?: string;
    limit?: string;
  };
}>("/recommendations", async (request) => {
  const budgetMax = parseOptionalInteger(request.query.budgetMax) ?? undefined;
  const usage = (request.query.usage ?? "balanced") as UsageProfile;
  const weights = profileWeights[usage in profileWeights ? usage : "balanced"];
  const limit = Math.min(24, Math.max(1, parseInteger(request.query.limit, 8) ?? 8));

  const values: unknown[] = [];
  const conditions = ["p.source_phone_id IS NOT NULL"];
  if (budgetMax !== undefined) {
    values.push(budgetMax);
    conditions.push(`p.price_inr IS NOT NULL AND p.price_inr <= $${values.length}`);
  }
  if (request.query.os === "ios") {
    conditions.push(`COALESCE(p.attributes->>'operating_system', '') ILIKE '%iOS%'`);
  } else if (request.query.os === "android") {
    conditions.push(`COALESCE(p.attributes->>'operating_system', '') ~* '(android|hyperos|one ui|coloros|originos|oxygenos|realme ui|funtouch|miui)'`);
  }
  if (request.query.brand) {
    values.push(request.query.brand);
    conditions.push(`p.brand = $${values.length}`);
  }
  if (request.query.compact === "true") {
    conditions.push(`p.display_inches IS NOT NULL AND p.display_inches <= 6.35`);
  }

  const rows = await pool.query(
    `SELECT p.slug, p.source_phone_id AS "sourcePhoneId", p.brand, p.model,
            p.release_year AS "releaseYear", p.category, p.summary, p.specs, p.color,
            p.manufacturer_url AS "manufacturerUrl", p.price_inr AS "priceInr",
            p.price_type AS "priceType",
            to_char(p.india_launch_date, 'YYYY-MM-DD') AS "launchDate",
            p.launch_date_evidence AS "launchDateEvidence", p.model_scope AS "modelScope",
            p.price_basis AS "priceBasis", p.price_information AS "priceInformation",
            p.market_availability_status AS "marketAvailabilityStatus",
            p.lifecycle_status AS "lifecycleStatus", p.retail_availability AS "retailAvailability",
            json_build_object(
              'network5gStatus', p.network_5g_status, 'ramMaxGb', p.ram_max_gb,
              'storageMaxGb', p.storage_max_gb, 'batteryMah', p.battery_mah,
              'refreshRateHz', p.refresh_rate_hz, 'displayInches', p.display_inches::float8,
              'wiredChargingW', p.wired_charging_w, 'weightG', p.weight_g::float8
            ) AS normalized,
            p.source_name AS "sourceName", p.source_url AS "sourceUrl",
            NULLIF(p.attributes->>'photo_url', '') AS "photoUrl",
            NULLIF(p.attributes->>'rear_photo_url', '') AS "rearPhotoUrl",
            to_char(p.checked_as_of, 'YYYY-MM-DD') AS "checkedAsOf",
            p.attributes
     FROM phones p
     WHERE ${conditions.join(" AND ")}
     ORDER BY p.release_year DESC, p.price_inr DESC NULLS LAST`,
    values,
  );

  const scored = rows.rows
    .map((row) => {
      const scorable: ScorablePhone = {
        slug: row.slug,
        brand: row.brand,
        model: row.model,
        releaseYear: row.releaseYear,
        priceInr: row.priceInr,
        ramMaxGb: row.normalized.ramMaxGb,
        storageMaxGb: row.normalized.storageMaxGb,
        batteryMah: row.normalized.batteryMah,
        refreshRateHz: row.normalized.refreshRateHz,
        displayInches: row.normalized.displayInches,
        wiredChargingW: row.normalized.wiredChargingW,
        network5gStatus: row.normalized.network5gStatus,
        attributes: row.attributes ?? {},
      };
      const { scores, reasons, disadvantages } = scorePhoneFactors(scorable, budgetMax);
      const { match, confidence } = calculateMatch(scores, weights);
      const { attributes: _attrs, ...phone } = row;
      return { phone, match, confidence, reasons, disadvantages };
    })
    .filter((item) => item.match !== null)
    .sort((a, b) => (b.match ?? 0) - (a.match ?? 0) || b.phone.releaseYear - a.phone.releaseYear)
    .slice(0, limit);

  return { items: scored, weights, usage };
});

app.get<{ Querystring: { currentSlug?: string; targetSlug?: string } }>(
  "/upgrade-advisor",
  async (request, reply) => {
    const { currentSlug, targetSlug } = request.query;
    if (!currentSlug || !targetSlug) {
      return reply.code(400).send({ error: "Provide both currentSlug and targetSlug" });
    }
    const res = await pool.query(
      `${phoneDetailSelect} WHERE p.slug = ANY($1::text[]) AND p.source_phone_id IS NOT NULL GROUP BY p.slug`,
      [[currentSlug, targetSlug]],
    );
    const current = res.rows.find((r) => r.slug === currentSlug);
    const target = res.rows.find((r) => r.slug === targetSlug);
    if (!current || !target) return reply.code(404).send({ error: "One or both phones were not found" });

    const diffs: Array<{
      aspect: string;
      currentValue: string;
      targetValue: string;
      verdict: "upgrade" | "downgrade" | "unchanged" | "unknown";
      note: string;
    }> = [];
    let upgradeCount = 0;
    let downgradeCount = 0;

    const cmpNum = (
      aspect: string,
      curVal: number | null,
      tgtVal: number | null,
      unit: string,
      noteUp: string,
      noteDown: string,
    ) => {
      if (curVal === null || tgtVal === null) {
        diffs.push({
          aspect,
          currentValue: curVal !== null ? `${curVal} ${unit}` : "Unknown",
          targetValue: tgtVal !== null ? `${tgtVal} ${unit}` : "Unknown",
          verdict: "unknown",
          note: "Insufficient source data to compare reliably.",
        });
        return;
      }
      if (tgtVal > curVal) {
        upgradeCount += 1;
        diffs.push({ aspect, currentValue: `${curVal} ${unit}`, targetValue: `${tgtVal} ${unit}`, verdict: "upgrade", note: noteUp });
      } else if (tgtVal < curVal) {
        downgradeCount += 1;
        diffs.push({ aspect, currentValue: `${curVal} ${unit}`, targetValue: `${tgtVal} ${unit}`, verdict: "downgrade", note: noteDown });
      } else {
        diffs.push({ aspect, currentValue: `${curVal} ${unit}`, targetValue: `${tgtVal} ${unit}`, verdict: "unchanged", note: "Matches your current phone." });
      }
    };

    cmpNum("RAM", current.normalized.ramMaxGb, target.normalized.ramMaxGb, "GB", "More memory for multitasking.", "Less RAM than your current phone.");
    cmpNum("Storage", current.normalized.storageMaxGb, target.normalized.storageMaxGb, "GB", "More built-in storage capacity.", "Less storage capacity.");
    cmpNum("Battery capacity", current.normalized.batteryMah, target.normalized.batteryMah, "mAh", "Larger battery cell (real-world endurance also depends on chipset).", "Smaller battery cell.");
    cmpNum("Display refresh rate", current.normalized.refreshRateHz, target.normalized.refreshRateHz, "Hz", "Smoother motion and scrolling.", "Lower peak refresh rate.");
    cmpNum("Wired charging", current.normalized.wiredChargingW, target.normalized.wiredChargingW, "W", "Higher peak wired charging wattage.", "Lower peak wired wattage.");

    if (target.releaseYear > current.releaseYear) {
      upgradeCount += 1;
      diffs.push({
        aspect: "Release generation",
        currentValue: String(current.releaseYear),
        targetValue: String(target.releaseYear),
        verdict: "upgrade",
        note: `${target.releaseYear - current.releaseYear} year(s) newer hardware & software lifecycle.`,
      });
    } else if (target.releaseYear < current.releaseYear) {
      downgradeCount += 1;
      diffs.push({
        aspect: "Release generation",
        currentValue: String(current.releaseYear),
        targetValue: String(target.releaseYear),
        verdict: "downgrade",
        note: "Older release year than your current phone.",
      });
    }

    const recommendation =
      upgradeCount >= 3 && downgradeCount <= 1
        ? "upgrade"
        : upgradeCount <= 1
          ? "keep_current"
          : "marginal";

    const summary =
      recommendation === "upgrade"
        ? `${target.brand} ${target.model} offers ${upgradeCount} clear hardware/generation improvements over ${current.brand} ${current.model}.`
        : recommendation === "keep_current"
          ? `Keeping your ${current.brand} ${current.model} is sensible — ${target.brand} ${target.model} offers minimal verified gains.`
          : `Mixed trade-offs: ${upgradeCount} improvement(s) vs. ${downgradeCount} potential downgrade(s).`;

    return { currentPhone: current, targetPhone: target, recommendation, summary, differences: diffs };
  },
);

app.get("/accessories", async () => {
  return { items: accessoryTypes };
});

app.get<{ Querystring: { phoneSlug?: string } }>("/accessories/compatibility", async (request, reply) => {
  const slug = request.query.phoneSlug;
  if (!slug) return { items: accessoryTypes.map((a) => ({ ...a, compatibility: "unknown", notes: "Select a phone to evaluate hardware compatibility." })) };
  const res = await pool.query<{ attributes: Record<string, string>; wired_charging_w: number | null }>(
    "SELECT attributes, wired_charging_w FROM phones WHERE slug = $1 AND source_phone_id IS NOT NULL",
    [slug],
  );
  if (!res.rowCount) return reply.code(404).send({ error: "Phone not found" });
  const row = res.rows[0]!;
  return {
    items: accessoryTypes.map((item) => ({
      ...item,
      ...evaluateAccessoryCompatibility(row.attributes ?? {}, row.wired_charging_w, item.slug),
    })),
  };
});

app.get<{ Params: { slug: string } }>("/phones/:slug/reviews", async (request) => {
  const res = await pool.query(
    `SELECT id, phone_slug AS "phoneSlug", author_label AS "authorLabel",
            verified_purchase AS "verifiedPurchase", ownership_duration AS "ownershipDuration",
            json_build_object(
              'overall', overall, 'camera', camera, 'battery', battery,
              'performance', performance, 'display', display, 'software', software, 'value', value_rating
            ) AS ratings,
            title, body, helpful_count AS "helpfulCount",
            to_char(created_at, 'YYYY-MM-DD') AS "createdAt"
     FROM phone_reviews
     WHERE phone_slug = $1 AND status = 'published'
     ORDER BY created_at DESC LIMIT 50`,
    [request.params.slug],
  );
  return { items: res.rows };
});

app.post<{
  Params: { slug: string };
  Body: {
    authorLabel?: string;
    ownershipDuration?: string;
    overall?: number;
    camera?: number;
    battery?: number;
    performance?: number;
    display?: number;
    software?: number;
    value?: number;
    title?: string;
    body?: string;
  };
}>("/phones/:slug/reviews", async (request, reply) => {
  const userId = typeof request.headers["x-user-id"] === "string" ? request.headers["x-user-id"] : null;
  if (!userId) {
    return reply.code(401).send({ error: "Sign in to submit a smartphone review." });
  }
  const b = request.body ?? {};
  const title = typeof b.title === "string" ? b.title.trim() : "";
  const body = typeof b.body === "string" ? b.body.trim() : "";
  const author = typeof b.authorLabel === "string" && b.authorLabel.trim() ? b.authorLabel.trim().slice(0, 60) : "Mobiquenza Member";
  const scores = [b.overall, b.camera, b.battery, b.performance, b.display, b.software, b.value].map((v) =>
    Number.isInteger(v) && Number(v) >= 1 && Number(v) <= 5 ? Number(v) : 0,
  );
  if (!title || title.length > 120 || !body || body.length < 15 || body.length > 2000 || scores.some((s) => s === 0)) {
    return reply.code(400).send({ error: "Provide valid 1-5 ratings, a title, and a review body (15-2000 chars)." });
  }
  const inserted = await pool.query(
    `INSERT INTO phone_reviews
      (phone_slug, author_user_id, author_label, ownership_duration, overall, camera, battery, performance, display, software, value_rating, title, body, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'pending')
     RETURNING id, status, to_char(created_at, 'YYYY-MM-DD') AS "createdAt"`,
    [request.params.slug, userId, author, b.ownershipDuration?.slice(0, 40) ?? null, ...scores, title, body],
  );
  return reply.code(201).send(inserted.rows[0]);
});

app.post<{
  Params: { slug: string };
  Body: { fieldName?: string; reportedIssue?: string; suggestedValue?: string; sourceUrl?: string };
}>("/phones/:slug/reports", async (request, reply) => {
  const b = request.body ?? {};
  const fieldName = typeof b.fieldName === "string" ? b.fieldName.trim().slice(0, 80) : "";
  const reportedIssue = typeof b.reportedIssue === "string" ? b.reportedIssue.trim().slice(0, 1000) : "";
  if (!fieldName || !reportedIssue) {
    return reply.code(400).send({ error: "fieldName and reportedIssue are required" });
  }
  const res = await pool.query(
    `INSERT INTO correction_reports (phone_slug, field_name, reported_issue, suggested_value, source_url)
     VALUES ($1, $2, $3, $4, $5) RETURNING id, status`,
    [request.params.slug, fieldName, reportedIssue, b.suggestedValue?.trim().slice(0, 300) ?? null, b.sourceUrl?.trim().slice(0, 300) ?? null],
  );
  return reply.code(201).send(res.rows[0]);
});

app.get("/admin/overview", async (request, reply) => {
  if (!requireAdmin(request, reply)) return;
  const [quality, reports, pendingReviews, queries, auditLogs] = await Promise.all([
    pool.query(`
      SELECT
        COUNT(*)::int AS "totalPhones",
        COUNT(*) FILTER (WHERE price_inr IS NULL)::int AS "missingPriceInr",
        COUNT(*) FILTER (WHERE NULLIF(attributes->>'photo_url', '') IS NULL)::int AS "missingPhoto",
        COUNT(*) FILTER (WHERE network_5g_status = 'unknown')::int AS "unknown5g",
        COUNT(*) FILTER (WHERE manufacturer_url IS NULL)::int AS "missingManufacturerUrl",
        (SELECT COUNT(DISTINCT phone_slug)::int FROM specification_verifications
         WHERE verification_status IN ('officially_verified', 'independently_verified', 'multiple_sources')) AS "verifiedPhones"
      FROM phones WHERE source_phone_id IS NOT NULL
    `),
    pool.query(`
      SELECT id, phone_slug AS "phoneSlug", field_name AS "fieldName", reported_issue AS "reportedIssue",
             suggested_value AS "suggestedValue", status, to_char(created_at, 'YYYY-MM-DD') AS "createdAt"
      FROM correction_reports ORDER BY created_at DESC LIMIT 30
    `),
    pool.query(`
      SELECT id, phone_slug AS "phoneSlug", author_label AS "authorLabel", title, body,
             overall, status, to_char(created_at, 'YYYY-MM-DD') AS "createdAt"
      FROM phone_reviews WHERE status = 'pending' ORDER BY created_at DESC LIMIT 30
    `),
    pool.query(`
      SELECT query, search_count AS "searchCount"
      FROM search_queries ORDER BY search_count DESC LIMIT 15
    `),
    pool.query(`
      SELECT id, actor_email AS "actorEmail", actor_role AS "actorRole", action,
             target_type AS "targetType", target_id AS "targetId",
             to_char(created_at, 'YYYY-MM-DD HH24:MI') AS "createdAt"
      FROM admin_audit_log ORDER BY created_at DESC LIMIT 25
    `),
  ]);
  return {
    dataQuality: quality.rows[0],
    recentReports: reports.rows,
    pendingReviews: pendingReviews.rows,
    topSearches: queries.rows,
    auditLogs: auditLogs.rows,
  };
});

app.patch<{ Params: { id: string }; Body: { status?: "open" | "resolved" | "dismissed" } }>(
  "/admin/reports/:id",
  async (request, reply) => {
    if (!requireAdmin(request, reply, new Set(["administrator", "editor", "moderator"]))) return;
    const status = request.body?.status;
    if (!status || !["open", "resolved", "dismissed"].includes(status)) {
      return reply.code(400).send({ error: "Invalid report status" });
    }
    const res = await pool.query(
      "UPDATE correction_reports SET status = $1 WHERE id = $2 RETURNING id, status",
      [status, request.params.id],
    );
    if (!res.rowCount) return reply.code(404).send({ error: "Report not found" });
    await logAdminAction(request, `report_${status}`, "correction_report", request.params.id, { status });
    return res.rows[0];
  },
);

app.patch<{ Params: { id: string }; Body: { status?: "published" | "pending" | "rejected" } }>(
  "/admin/reviews/:id",
  async (request, reply) => {
    if (!requireAdmin(request, reply, new Set(["administrator", "moderator"]))) return;
    const status = request.body?.status;
    if (!status || !["published", "pending", "rejected"].includes(status)) {
      return reply.code(400).send({ error: "Invalid review status" });
    }
    const res = await pool.query(
      "UPDATE phone_reviews SET status = $1 WHERE id = $2 RETURNING id, status",
      [status, request.params.id],
    );
    if (!res.rowCount) return reply.code(404).send({ error: "Review not found" });
    await logAdminAction(request, `review_${status}`, "phone_review", request.params.id, { status });
    return res.rows[0];
  },
);

app.post<{
  Body: {
    phoneSlug?: string;
    fieldName?: string;
    verificationStatus?: string;
    evidenceUrl?: string;
    notes?: string;
  };
}>("/admin/verifications", async (request, reply) => {
  if (!requireAdmin(request, reply, new Set(["administrator", "editor"]))) return;
  const b = request.body ?? {};
  const allowed = new Set([
    "officially_verified",
    "independently_verified",
    "multiple_sources",
    "source_reported",
    "conflicting",
    "unverified",
  ]);
  if (!b.phoneSlug || !b.fieldName || !b.verificationStatus || !allowed.has(b.verificationStatus)) {
    return reply.code(400).send({ error: "Invalid verification payload" });
  }
  const res = await pool.query(
    `INSERT INTO specification_verifications (phone_slug, field_name, verification_status, evidence_url, verified_at, verification_notes)
     VALUES ($1, $2, $3, $4, now(), $5)
     ON CONFLICT (phone_slug, field_name) DO UPDATE SET
       verification_status = EXCLUDED.verification_status,
       evidence_url = EXCLUDED.evidence_url,
       verified_at = now(),
       verification_notes = EXCLUDED.verification_notes
     RETURNING id, phone_slug AS "phoneSlug", field_name AS "fieldName", verification_status AS "verificationStatus"`,
    [b.phoneSlug, b.fieldName, b.verificationStatus, b.evidenceUrl ?? null, b.notes ?? null],
  );
  await logAdminAction(request, "upsert_verification", "phone", b.phoneSlug, {
    fieldName: b.fieldName,
    verificationStatus: b.verificationStatus,
  });
  return res.rows[0];
});

app.post<{ Body: { question?: string } }>("/ai/ask", async (request, reply) => {
  const question = request.body?.question?.trim() ?? "";
  if (!question || question.length > 300) {
    return reply.code(400).send({ error: "Ask a question up to 300 characters." });
  }
  const brandRows = await pool.query<{ brand: string }>("SELECT DISTINCT brand FROM phones WHERE source_phone_id IS NOT NULL");
  const parsed = parseNaturalLanguageQuery(question, brandRows.rows.map((r) => r.brand));

  const values: unknown[] = [];
  const conditions = ["p.source_phone_id IS NOT NULL"];
  if (parsed.brand) {
    values.push(parsed.brand);
    conditions.push(`p.brand = $${values.length}`);
  }
  if (parsed.priceMax) {
    values.push(parsed.priceMax);
    conditions.push(`p.price_inr IS NOT NULL AND p.price_inr <= $${values.length}`);
  }
  if (parsed.batteryMin) {
    values.push(parsed.batteryMin);
    conditions.push(`p.battery_mah IS NOT NULL AND p.battery_mah >= $${values.length}`);
  }
  if (parsed.ramMin) {
    values.push(parsed.ramMin);
    conditions.push(`p.ram_max_gb IS NOT NULL AND p.ram_max_gb >= $${values.length}`);
  }
  if (parsed.network5g) conditions.push(`p.network_5g_status = 'supported'`);
  if (parsed.os === "ios") conditions.push(`COALESCE(p.attributes->>'operating_system', '') ILIKE '%iOS%'`);
  if (parsed.os === "android") conditions.push(`COALESCE(p.attributes->>'operating_system', '') ~* '(android|hyperos|one ui|coloros|originos|oxygenos|realme ui|funtouch|miui)'`);
  if (parsed.wirelessCharging) conditions.push(`p.wireless_charging_status = 'supported'`);
  if (parsed.compact) conditions.push(`p.display_inches IS NOT NULL AND p.display_inches <= 6.35`);
  if (parsed.displayTech === "amoled") conditions.push(`COALESCE(p.attributes->>'display_type', '') ~* '(amoled|oled|ltpo)'`);
  if (parsed.q) {
    values.push(`%${escapeLikePattern(parsed.q)}%`);
    conditions.push(`(p.brand || ' ' || p.model || ' ' || p.summary || ' ' || p.attributes::text) ILIKE $${values.length} ESCAPE '\\'`);
  }

  const matches = await pool.query(
    `SELECT p.slug, p.brand, p.model, p.release_year AS "releaseYear",
            p.price_inr AS "priceInr", p.price_information AS "priceInformation",
            p.summary, p.source_name AS "sourceName", p.source_url AS "sourceUrl",
            NULLIF(p.attributes->>'photo_url', '') AS "photoUrl"
     FROM phones p
     WHERE ${conditions.join(" AND ")}
     ORDER BY p.release_year DESC, p.price_inr DESC NULLS LAST
     LIMIT 5`,
    values,
  );

  const summary = matches.rows.length > 0
    ? `Found ${matches.rows.length} grounded catalog match(es) for your query. Always verify live retail stock and pricing before purchase.`
    : "No exact catalog matches were found for all constraints. Try broadening your budget or feature filters.";

  return {
    answer: summary,
    parsedFilters: parsed,
    phones: matches.rows,
    grounded: true,
    externalAiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    limitations: [
      "Retailer live stock and current discounts require external retailer API credentials.",
      ...(process.env.GEMINI_API_KEY?.trim() ? [] : ["Deterministic grounded search mode is active (GEMINI_API_KEY not configured)."]),
    ],
  };
});

app.get<{ Params: { slug: string } }>("/phones/:slug/software", async (request) => {
  const [supportRes, phoneRes] = await Promise.all([
    pool.query(
      `SELECT phone_slug AS "phoneSlug", launch_os AS "launchOs", promised_os_upgrades AS "promisedOsUpgrades",
              to_char(security_support_until, 'YYYY-MM-DD') AS "securitySupportUntil",
              latest_documented_os AS "latestDocumentedOs",
              to_char(latest_documented_patch, 'YYYY-MM-DD') AS "latestDocumentedPatch",
              source_url AS "sourceUrl", to_char(verified_at, 'YYYY-MM-DD') AS "verifiedAt", notes
       FROM phone_software_support WHERE phone_slug = $1`,
      [request.params.slug],
    ),
    pool.query<{ operatingSystem: string | null; osUpdates: string | null; sourceUrl: string | null }>(
      `SELECT NULLIF(attributes->>'operating_system', '') AS "operatingSystem",
              NULLIF(attributes->>'os_updates', '') AS "osUpdates",
              source_url AS "sourceUrl"
       FROM phones WHERE slug = $1`,
      [request.params.slug],
    ),
  ]);
  if (supportRes.rowCount) return supportRes.rows[0];
  const phone = phoneRes.rows[0];
  return {
    phoneSlug: request.params.slug,
    launchOs: phone?.operatingSystem ?? null,
    promisedOsUpgrades: null,
    securitySupportUntil: null,
    latestDocumentedOs: null,
    latestDocumentedPatch: null,
    sourceUrl: phone?.sourceUrl ?? null,
    verifiedAt: null,
    notes: phone?.osUpdates
      ? `Source-reported policy: ${phone.osUpdates}. Exact end-of-support date not independently verified.`
      : "Manufacturer software update commitment has not been independently verified yet.",
  };
});

app.get("/software-support", async () => {
  const res = await pool.query(
    `SELECT p.slug, p.brand, p.model, p.release_year AS "releaseYear",
            NULLIF(p.attributes->>'operating_system', '') AS "launchOs",
            NULLIF(p.attributes->>'os_updates', '') AS "osUpdatesPolicy",
            s.promised_os_upgrades AS "promisedOsUpgrades",
            to_char(s.security_support_until, 'YYYY-MM-DD') AS "securitySupportUntil",
            s.latest_documented_os AS "latestDocumentedOs"
     FROM phones p
     LEFT JOIN phone_software_support s ON s.phone_slug = p.slug
     WHERE p.source_phone_id IS NOT NULL AND p.catalog_active = TRUE
     ORDER BY p.release_year DESC, p.brand ASC, p.model ASC
     LIMIT 60`,
  );
  return { items: res.rows };
});

app.get<{ Querystring: { phoneSlug?: string } }>("/accessories/products", async (request) => {
  const values: unknown[] = [];
  const where = request.query.phoneSlug
    ? `WHERE ac.phone_slug = $${values.push(request.query.phoneSlug)}`
    : "";
  const res = await pool.query(
    `SELECT ap.id, ap.slug, ap.brand, ap.product_name AS "productName", ap.category,
            ap.description, ap.manufacturer_url AS "manufacturerUrl", ap.image_url AS "imageUrl",
            ac.compatibility_status AS "compatibilityStatus", ac.evidence_url AS "evidenceUrl",
            ac.verification_notes AS "verificationNotes"
     FROM accessory_products ap
     LEFT JOIN accessory_product_compatibility ac ON ac.accessory_id = ap.id
     ${where}
     ORDER BY ap.category ASC, ap.product_name ASC
     LIMIT 60`,
    values,
  );
  return { items: res.rows };
});

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

app.get("/sitemap.xml", async (_request, reply) => {
  const siteUrl = process.env.SITE_URL?.trim() || "http://localhost:8080";
  const base = new URL(siteUrl);
  const slugsRes = await pool.query<{ slug: string }>(
    "SELECT slug FROM phones WHERE source_phone_id IS NOT NULL AND catalog_active = TRUE ORDER BY release_year DESC, slug ASC",
  );
  const staticRoutes = ["/", "/phones", "/brands", "/compare", "/news", "/guides", "/launches", "/find-my-phone", "/software-support"];
  const routes = [
    ...staticRoutes,
    ...slugsRes.rows.map((r) => `/phones/${encodeURIComponent(r.slug)}`),
  ];
  const urls = routes
    .map((route) => `<url><loc>${escapeXml(new URL(route, base).href)}</loc></url>`)
    .join("");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`;
  reply.header("Content-Type", "application/xml; charset=utf-8");
  return xml;
});

app.addHook("onClose", async () => pool.end());

await initializeDatabase();
await app.listen({ host: "0.0.0.0", port: Number(process.env.PORT ?? 4001) });
