import Fastify from "fastify";
import { Pool } from "pg";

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
      retailer TEXT NOT NULL CHECK (retailer IN ('amazon', 'flipkart')),
      search_query TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS outbound_clicks_created_at_idx ON outbound_clicks (created_at DESC);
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

app.get<{ Querystring: { retailer?: string; q?: string } }>("/offers/outbound", async (request, reply) => {
  const retailer = request.query.retailer;
  const query = normalizeQuery(request.query.q);
  if (!retailer || !Object.hasOwn(retailers, retailer) || !query) {
    return reply.code(400).send({ error: "Invalid retailer or search query" });
  }

  const retailerId = retailer as RetailerId;
  await pool.query("INSERT INTO outbound_clicks (retailer, search_query) VALUES ($1, $2)", [retailerId, query]);
  return reply.redirect(buildSearchUrl(retailerId, query), 302);
});

app.addHook("onClose", async () => pool.end());

await initializeDatabase();
await app.listen({ host: "0.0.0.0", port: Number(process.env.PORT ?? 4003) });
