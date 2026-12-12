import { timingSafeEqual } from "node:crypto";
import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import { Pool } from "pg";
import { evaluatePricePosition, evaluatePurchaseTiming } from "./pricing.js";

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function requireOffersAdmin(request: FastifyRequest, reply: FastifyReply): boolean {
  const configured = process.env.ADMIN_API_KEY?.trim();
  const providedKey = request.headers["x-admin-key"];
  const keyOk = Boolean(configured && typeof providedKey === "string" && safeEqual(providedKey, configured));

  const internalSecret = process.env.INTERNAL_SERVICE_SECRET?.trim();
  const providedInternal = request.headers["x-internal-secret"];
  const internalOk = !internalSecret || (typeof providedInternal === "string" && safeEqual(providedInternal, internalSecret));
  const role = request.headers["x-user-role"];
  const userId = request.headers["x-user-id"];
  const roleOk =
    internalOk &&
    typeof userId === "string" &&
    userId.length > 0 &&
    (role === "administrator" || role === "editor");

  if (!keyOk && !roleOk) {
    reply.code(403).send({ error: "Administrator authorization required" });
    return false;
  }
  reply.header("Cache-Control", "no-store");
  return true;
}

const app = Fastify({ logger: true });
const pool = process.env.DATABASE_URL
  ? new Pool({ connectionString: process.env.DATABASE_URL })
  : new Pool();
const retailers = {
  amazon: { name: "Amazon India", origin: "https://www.amazon.in/s" },
  flipkart: { name: "Flipkart", origin: "https://www.flipkart.com/search" },
} as const;

type RetailerId = keyof typeof retailers;

function buildSearchUrl(retailer: RetailerId, query: string): string {
  const url = new URL(retailers[retailer].origin);
  url.searchParams.set(retailer === "amazon" ? "k" : "q", query);
  const affiliateTag = retailer === "amazon" ? process.env.AMAZON_AFFILIATE_TAG?.trim() : undefined;
  if (affiliateTag) url.searchParams.set("tag", affiliateTag);
  return url.toString();
}

function normalizeQuery(value: string | undefined): string | null {
  const query = value?.trim();
  if (!query || query.length < 2 || query.length > 120) return null;
  return query;
}

async function initializeDatabase(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS outbound_clicks (
      id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      retailer TEXT NOT NULL CHECK (retailer IN ('amazon', 'flipkart', 'croma', 'reliance', 'vijaysales')),
      search_query TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS outbound_clicks_created_at_idx ON outbound_clicks (created_at DESC);
    CREATE TABLE IF NOT EXISTS retailer_offers (
      id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      phone_slug TEXT NOT NULL,
      variant_key TEXT NOT NULL,
      retailer TEXT NOT NULL,
      product_url TEXT NOT NULL,
      seller_name TEXT,
      price_inr INTEGER CHECK (price_inr > 0),
      availability TEXT NOT NULL DEFAULT 'unknown',
      verified_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (phone_slug, variant_key, retailer, product_url)
    );
    CREATE TABLE IF NOT EXISTS price_history (
      id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      phone_slug TEXT NOT NULL,
      variant_key TEXT NOT NULL,
      retailer TEXT NOT NULL,
      price_inr INTEGER NOT NULL CHECK (price_inr > 0),
      recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS price_history_lookup_idx
      ON price_history (phone_slug, variant_key, retailer, recorded_at DESC);
    CREATE TABLE IF NOT EXISTS notification_outbox (
      id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      user_id TEXT NOT NULL,
      phone_slug TEXT NOT NULL,
      target_price_inr INTEGER NOT NULL CHECK (target_price_inr > 0),
      observed_price_inr INTEGER NOT NULL CHECK (observed_price_inr > 0),
      channel TEXT NOT NULL DEFAULT 'email',
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'skipped')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      sent_at TIMESTAMPTZ
    );
  `);
}

app.get("/health", async () => {
  await pool.query("SELECT 1");
  return { status: "ok", service: "offers" };
});

app.get<{ Querystring: { q?: string } }>("/offers", async (request, reply) => {
  const query = normalizeQuery(request.query.q);
  if (!query) {
    return reply.code(400).send({ error: "Search query must be between 2 and 120 characters" });
  }
  return {
    links: (Object.keys(retailers) as RetailerId[]).map((retailer) => ({
      retailer: retailers[retailer].name,
      label: `Check on ${retailers[retailer].name}`,
      url: `/api/offers/outbound?retailer=${retailer}&q=${encodeURIComponent(query)}`,
    })),
  };
});

app.get<{ Params: { slug: string } }>("/offers/phone/:slug", async (request) => {
  const result = await pool.query(
    `SELECT id, phone_slug AS "phoneSlug", variant_key AS "variantKey", retailer,
            product_url AS "productUrl", seller_name AS "sellerName",
            price_inr AS "priceInr", availability,
            to_char(verified_at, 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "verifiedAt"
     FROM retailer_offers
     WHERE phone_slug = $1
     ORDER BY price_inr ASC NULLS LAST, verified_at DESC NULLS LAST`,
    [request.params.slug],
  );
  return { items: result.rows };
});

app.get<{ Params: { slug: string }; Querystring: { days?: string; variantKey?: string } }>(
  "/offers/price-history/:slug",
  async (request) => {
    const days = Math.min(365, Math.max(1, Number(request.query.days ?? 90) || 90));
    const values: unknown[] = [request.params.slug, String(days)];
    const variantCondition = request.query.variantKey
      ? ` AND variant_key = $${values.push(request.query.variantKey)}`
      : "";
    const result = await pool.query<{
      retailer: string;
      variantKey: string;
      priceInr: number;
      recordedAt: string;
    }>(
      `SELECT retailer, variant_key AS "variantKey", price_inr AS "priceInr",
              to_char(recorded_at, 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "recordedAt"
       FROM price_history
       WHERE phone_slug = $1 AND recorded_at >= NOW() - ($2 || ' days')::interval${variantCondition}
       ORDER BY recorded_at ASC`,
      values,
    );
    const prices = result.rows.map((r) => r.priceInr);
    return {
      items: result.rows,
      summary: prices.length
        ? {
            lowest: Math.min(...prices),
            highest: Math.max(...prices),
            average: Math.round(prices.reduce((a, b) => a + b, 0) / prices.length),
            latest: prices[prices.length - 1]!,
          }
        : null,
    };
  },
);

app.get<{ Params: { slug: string }; Querystring: { variantKey?: string; currentPriceInr?: string } }>(
  "/offers/price-position/:slug",
  async (request) => {
    const values: unknown[] = [request.params.slug];
    const variantClause = request.query.variantKey ? ` AND variant_key = $${values.push(request.query.variantKey)}` : "";
    const [histRes, offerRes] = await Promise.all([
      pool.query<{ priceInr: number; recordedAt: Date }>(
        `SELECT price_inr AS "priceInr", recorded_at AS "recordedAt"
         FROM price_history
         WHERE phone_slug = $1${variantClause}
         ORDER BY recorded_at DESC LIMIT 180`,
        values,
      ),
      pool.query<{ priceInr: number | null; verifiedAt: Date | null }>(
        `SELECT price_inr AS "priceInr", verified_at AS "verifiedAt"
         FROM retailer_offers
         WHERE phone_slug = $1${variantClause} AND price_inr IS NOT NULL
         ORDER BY price_inr ASC LIMIT 1`,
        values,
      ),
    ]);
    const historyPrices = histRes.rows.map((r) => r.priceInr);
    const oldest = histRes.rows[histRes.rows.length - 1]?.recordedAt;
    const newest = histRes.rows[0]?.recordedAt;
    const observedDays =
      oldest && newest ? Math.max(0, Math.round((newest.getTime() - oldest.getTime()) / 86_400_000)) : 0;
    const freshOffer = offerRes.rows[0];
    const currentOfferFresh = Boolean(
      freshOffer?.verifiedAt && Date.now() - freshOffer.verifiedAt.getTime() <= 48 * 3_600_000,
    );
    const current = freshOffer?.priceInr ?? (request.query.currentPriceInr ? Number(request.query.currentPriceInr) : null);
    const timing = evaluatePurchaseTiming({
      currentPrice: Number.isFinite(current) ? current : null,
      historicalPrices: historyPrices,
      observedDays,
      currentOfferFresh,
    });
    const legacy = evaluatePricePosition(Number.isFinite(current) ? current : null, historyPrices);
    return { ...legacy, timing };
  },
);

app.get("/offers/analytics", async (request, reply) => {
  if (!requireOffersAdmin(request, reply)) return;
  const result = await pool.query<{ retailer: string; clicks: string }>(
    `SELECT retailer, COUNT(*)::text AS clicks
     FROM outbound_clicks
     GROUP BY retailer
     ORDER BY COUNT(*) DESC`,
  );
  return { items: result.rows.map((r) => ({ retailer: r.retailer, clicks: Number(r.clicks) })) };
});

app.get<{ Querystring: { retailer?: string; q?: string } }>("/offers/outbound", async (request, reply) => {
  const retailer = request.query.retailer;
  const query = normalizeQuery(request.query.q);
  if (!retailer || !Object.hasOwn(retailers, retailer) || !query) {
    return reply.code(400).send({ error: "Invalid retailer or search query" });
  }

  const retailerId = retailer as RetailerId;
  try {
    await pool.query("INSERT INTO outbound_clicks (retailer, search_query) VALUES ($1, $2)", [retailerId, query]);
  } catch (error) {
    request.log.warn({ err: error, retailer: retailerId }, "Outbound analytics insert failed");
  }
  return reply.redirect(buildSearchUrl(retailerId, query), 302);
});

app.addHook("onClose", async () => pool.end());

await initializeDatabase();
await app.listen({ host: "0.0.0.0", port: Number(process.env.PORT ?? 4003) });
