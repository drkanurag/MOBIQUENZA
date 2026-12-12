import { timingSafeEqual } from "node:crypto";
import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import { Pool } from "pg";
import { fetchApprovedFeed, type ApprovedSourceRecord } from "./ingestion/rss-provider.js";
import { canonicalizeArticleUrl, createArticleSlug } from "./security/url.js";

const app = Fastify({ logger: true });
const pool = process.env.DATABASE_URL
  ? new Pool({ connectionString: process.env.DATABASE_URL })
  : new Pool();

export const NEWS_CATEGORIES = [
  { id: "smartphone-news", label: "Smartphone News" },
  { id: "india-tech", label: "India Tech" },
  { id: "upcoming-launches", label: "Upcoming Launches" },
  { id: "rumors-leaks", label: "Rumors & Leaks" },
  { id: "android", label: "Android" },
  { id: "apple-ios", label: "Apple & iOS" },
  { id: "ai", label: "Artificial Intelligence" },
  { id: "processors", label: "Processors" },
  { id: "gadgets", label: "Gadgets" },
  { id: "wearables", label: "Wearables" },
  { id: "accessories", label: "Accessories" },
  { id: "cybersecurity", label: "Cybersecurity" },
  { id: "telecom-5g", label: "Telecom & 5G" },
  { id: "business-industry", label: "Business & Industry" },
  { id: "reviews", label: "Reviews" },
  { id: "deals", label: "Deals" },
  { id: "buying-guides", label: "Buying Guides" },
  { id: "software-updates", label: "Software Updates" },
] as const;

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function hasValidInternalTrust(request: FastifyRequest): boolean {
  const internalSecret = process.env.INTERNAL_SERVICE_SECRET?.trim();
  if (!internalSecret) return true;
  const provided = request.headers["x-internal-secret"];
  return typeof provided === "string" && safeEqual(provided, internalSecret);
}

function requireNewsAdmin(request: FastifyRequest, reply: FastifyReply): boolean {
  const configured = process.env.ADMIN_API_KEY?.trim();
  const providedKey = request.headers["x-admin-key"];
  const keyOk = Boolean(configured && typeof providedKey === "string" && safeEqual(providedKey, configured));
  const role = request.headers["x-user-role"];
  const userId = request.headers["x-user-id"];
  const roleOk =
    hasValidInternalTrust(request) &&
    typeof userId === "string" &&
    userId.length > 0 &&
    (role === "administrator" || role === "editor");
  if (!keyOk && !roleOk) {
    reply.code(403).send({ error: "News administrator authorization required" });
    return false;
  }
  reply.header("Cache-Control", "no-store");
  return true;
}

function classifyArticleCategory(title: string, excerpt?: string): string {
  const text = `${title} ${excerpt ?? ""}`.toLowerCase();
  if (/\b(rumor|leak|tipped|render leak|allegedly)\b/.test(text)) return "rumors-leaks";
  if (/\b(software update|security patch|one ui|ios \d|android \d|ota)\b/.test(text)) return "software-updates";
  if (/\b(iphone|ios|apple|ipad|mac)\b/.test(text)) return "apple-ios";
  if (/\b(android|pixel|hyperos|oxygenos)\b/.test(text)) return "android";
  if (/\b(snapdragon|dimensity|mediatek|exynos|tensor|chipset|processor)\b/.test(text)) return "processors";
  if (/\b(5g|airtel|jio|vi|telecom|spectrum)\b/.test(text)) return "telecom-5g";
  if (/\b(india|rupee|inr|flipkart|amazon india)\b/.test(text)) return "india-tech";
  if (/\b(ai|artificial intelligence|gemini|llm|neural)\b/.test(text)) return "ai";
  if (/\b(watch|wearable|fitness band|ring)\b/.test(text)) return "wearables";
  if (/\b(charger|earbuds|tws|power bank|case|accessory)\b/.test(text)) return "accessories";
  if (/\b(security|vulnerability|cve|breach|malware)\b/.test(text)) return "cybersecurity";
  if (/\b(review|hands-on|camera test)\b/.test(text)) return "reviews";
  if (/\b(deal|discount|sale|offer|price drop)\b/.test(text)) return "deals";
  if (/\b(upcoming|launching soon|teaser|announced)\b/.test(text)) return "upcoming-launches";
  return "smartphone-news";
}

const CANDIDATE_SOURCES = [
  { name: "GSMArena", websiteUrl: "https://www.gsmarena.com", feedUrl: "https://www.gsmarena.com/rss-news-reviews.php3", providerType: "rss" },
  { name: "Android Authority", websiteUrl: "https://www.androidauthority.com", feedUrl: "https://www.androidauthority.com/feed/", providerType: "rss" },
  { name: "Gadgets 360", websiteUrl: "https://www.gadgets360.com", feedUrl: "https://www.gadgets360.com/rss/mobiles/feeds", providerType: "rss" },
  { name: "91mobiles", websiteUrl: "https://www.91mobiles.com", feedUrl: null, providerType: "manual_or_licensed" },
  { name: "The Verge", websiteUrl: "https://www.theverge.com", feedUrl: "https://www.theverge.com/rss/index.xml", providerType: "rss" },
  { name: "TechCrunch", websiteUrl: "https://techcrunch.com", feedUrl: "https://techcrunch.com/feed/", providerType: "rss" },
  { name: "Engadget", websiteUrl: "https://www.engadget.com", feedUrl: "https://www.engadget.com/rss.xml", providerType: "rss" },
  { name: "Wired", websiteUrl: "https://www.wired.com", feedUrl: "https://www.wired.com/feed/rss", providerType: "rss" },
  { name: "Digit", websiteUrl: "https://www.digit.in", feedUrl: null, providerType: "manual_or_licensed" },
  { name: "Smartprix", websiteUrl: "https://www.smartprix.com", feedUrl: null, providerType: "manual_or_licensed" },
  { name: "Apple Newsroom", websiteUrl: "https://www.apple.com/newsroom/", feedUrl: "https://www.apple.com/newsroom/rss-feed.rss", providerType: "official_press" },
  { name: "Samsung Newsroom", websiteUrl: "https://news.samsung.com/in/", feedUrl: "https://news.samsung.com/in/feed", providerType: "official_press" },
  { name: "Google Blog", websiteUrl: "https://blog.google", feedUrl: "https://blog.google/rss/", providerType: "official_press" },
  { name: "Qualcomm News", websiteUrl: "https://www.qualcomm.com/news", feedUrl: null, providerType: "official_press" },
  { name: "MediaTek News", websiteUrl: "https://corp.mediatek.com/news-events", feedUrl: null, providerType: "official_press" },
];

async function initializeDatabase(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS news_sources (
      id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      website_url TEXT NOT NULL,
      feed_url TEXT,
      provider_type TEXT NOT NULL,
      terms_url TEXT,
      rights_approved BOOLEAN NOT NULL DEFAULT FALSE,
      enabled BOOLEAN NOT NULL DEFAULT FALSE,
      allow_excerpt BOOLEAN NOT NULL DEFAULT FALSE,
      allow_thumbnail BOOLEAN NOT NULL DEFAULT FALSE,
      approved_at TIMESTAMPTZ,
      approved_by UUID,
      approval_notes TEXT,
      refresh_interval_minutes INTEGER NOT NULL DEFAULT 30 CHECK (refresh_interval_minutes BETWEEN 15 AND 1440),
      last_error TEXT,
      last_attempted_fetch TIMESTAMPTZ,
      consecutive_failures INTEGER NOT NULL DEFAULT 0,
      etag TEXT,
      last_modified TEXT,
      last_successful_fetch TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE news_sources ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
    ALTER TABLE news_sources ADD COLUMN IF NOT EXISTS approved_by UUID;
    ALTER TABLE news_sources ADD COLUMN IF NOT EXISTS approval_notes TEXT;
    ALTER TABLE news_sources ADD COLUMN IF NOT EXISTS refresh_interval_minutes INTEGER NOT NULL DEFAULT 30;
    ALTER TABLE news_sources ADD COLUMN IF NOT EXISTS last_error TEXT;
    ALTER TABLE news_sources ADD COLUMN IF NOT EXISTS last_attempted_fetch TIMESTAMPTZ;
    ALTER TABLE news_sources ADD COLUMN IF NOT EXISTS consecutive_failures INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE news_sources ADD COLUMN IF NOT EXISTS etag TEXT;
    ALTER TABLE news_sources ADD COLUMN IF NOT EXISTS last_modified TEXT;

    CREATE TABLE IF NOT EXISTS news_articles (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      source_id BIGINT NOT NULL REFERENCES news_sources(id),
      external_id TEXT,
      canonical_url TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      excerpt TEXT,
      author TEXT,
      image_url TEXT,
      category TEXT NOT NULL,
      region TEXT,
      language TEXT NOT NULL DEFAULT 'en',
      published_at TIMESTAMPTZ,
      event_date DATE,
      publication_date_verified BOOLEAN NOT NULL DEFAULT FALSE,
      updated_at TIMESTAMPTZ,
      fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      publication_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (publication_status IN ('pending', 'published', 'rejected', 'archived'))
    );
    ALTER TABLE news_articles ALTER COLUMN published_at DROP NOT NULL;
    ALTER TABLE news_articles ADD COLUMN IF NOT EXISTS event_date DATE;
    ALTER TABLE news_articles ADD COLUMN IF NOT EXISTS publication_date_verified BOOLEAN NOT NULL DEFAULT FALSE;
    CREATE INDEX IF NOT EXISTS news_published_idx ON news_articles (publication_status, published_at DESC NULLS LAST, id DESC);
    CREATE INDEX IF NOT EXISTS news_category_idx ON news_articles (category, published_at DESC NULLS LAST);

    CREATE TABLE IF NOT EXISTS news_tags (
      id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE
    );
    CREATE TABLE IF NOT EXISTS news_article_tags (
      article_id UUID NOT NULL REFERENCES news_articles(id) ON DELETE CASCADE,
      tag_id BIGINT NOT NULL REFERENCES news_tags(id) ON DELETE CASCADE,
      PRIMARY KEY (article_id, tag_id)
    );
    CREATE TABLE IF NOT EXISTS news_phone_references (
      article_id UUID NOT NULL REFERENCES news_articles(id) ON DELETE CASCADE,
      phone_slug TEXT NOT NULL,
      relevance_score NUMERIC(5, 4),
      PRIMARY KEY (article_id, phone_slug)
    );
    CREATE TABLE IF NOT EXISTS news_import_jobs (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      source_id BIGINT REFERENCES news_sources(id),
      status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'completed', 'failed')),
      articles_received INTEGER DEFAULT 0,
      articles_inserted INTEGER DEFAULT 0,
      articles_updated INTEGER DEFAULT 0,
      error_message TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      started_at TIMESTAMPTZ,
      completed_at TIMESTAMPTZ
    );
  `);

  for (const s of CANDIDATE_SOURCES) {
    await pool.query(
      `INSERT INTO news_sources (name, website_url, feed_url, provider_type)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (name) DO NOTHING`,
      [s.name, s.websiteUrl, s.feedUrl, s.providerType],
    );
  }
}

async function refreshApprovedFeeds(jobId?: string): Promise<{ sourcesChecked: number; articlesUpserted: number }> {
  if (jobId) {
    await pool.query("UPDATE news_import_jobs SET status = 'running', started_at = NOW() WHERE id = $1", [jobId]);
  }
  const res = await pool.query<ApprovedSourceRecord>(
    `SELECT id, name, feed_url, rights_approved, enabled, allow_excerpt, allow_thumbnail, etag, last_modified
     FROM news_sources
     WHERE rights_approved = TRUE AND enabled = TRUE AND feed_url IS NOT NULL`,
  );
  let articlesUpserted = 0;
  try {
    for (const source of res.rows) {
      await pool.query("UPDATE news_sources SET last_attempted_fetch = NOW() WHERE id = $1", [source.id]);
      try {
        const fetched = await fetchApprovedFeed(source);
        if (!fetched.notModified) {
          for (const item of fetched.articles) {
            const category = classifyArticleCategory(item.title, item.excerpt);
            const uniqueSlug = createArticleSlug(item.title, item.url);
            const status = item.publicationDateVerified ? "published" : "pending";
            await pool.query(
              `INSERT INTO news_articles
                (source_id, external_id, canonical_url, slug, title, excerpt, author, image_url, category, published_at, publication_date_verified, publication_status)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
               ON CONFLICT (canonical_url) DO UPDATE SET
                 title = EXCLUDED.title,
                 excerpt = COALESCE(EXCLUDED.excerpt, news_articles.excerpt),
                 image_url = COALESCE(EXCLUDED.image_url, news_articles.image_url),
                 published_at = COALESCE(EXCLUDED.published_at, news_articles.published_at),
                 publication_date_verified = EXCLUDED.publication_date_verified OR news_articles.publication_date_verified,
                 updated_at = NOW()`,
              [
                source.id,
                item.externalId ?? null,
                item.url,
                uniqueSlug,
                item.title,
                item.excerpt ?? null,
                item.author ?? null,
                item.imageUrl ?? null,
                category,
                item.publishedAt,
                item.publicationDateVerified,
                status,
              ],
            );
            articlesUpserted += 1;
          }
        }
        await pool.query(
          `UPDATE news_sources
           SET last_successful_fetch = NOW(), consecutive_failures = 0, last_error = NULL,
               etag = COALESCE($2, etag), last_modified = COALESCE($3, last_modified)
           WHERE id = $1`,
          [source.id, fetched.etag ?? null, fetched.lastModified ?? null],
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Feed fetch error";
        await pool.query(
          `UPDATE news_sources
           SET consecutive_failures = consecutive_failures + 1, last_error = $2
           WHERE id = $1`,
          [source.id, msg.slice(0, 400)],
        );
        app.log.warn({ err, source: source.name }, "Approved feed refresh failed");
      }
    }
    if (jobId) {
      await pool.query(
        `UPDATE news_import_jobs
         SET status = 'completed', articles_received = $2, articles_inserted = $2, completed_at = NOW()
         WHERE id = $1`,
        [jobId, articlesUpserted],
      );
    }
  } catch (err) {
    if (jobId) {
      await pool.query(
        `UPDATE news_import_jobs SET status = 'failed', error_message = $2, completed_at = NOW() WHERE id = $1`,
        [jobId, err instanceof Error ? err.message : "Refresh failed"],
      );
    }
    throw err;
  }
  return { sourcesChecked: res.rows.length, articlesUpserted };
}

async function runNewsRefreshWithLock(jobId?: string): Promise<{ skipped?: boolean; reason?: string; sourcesChecked?: number; articlesUpserted?: number }> {
  const client = await pool.connect();
  let locked = false;
  try {
    const result = await client.query<{ locked: boolean }>("SELECT pg_try_advisory_lock($1) AS locked", [810042]);
    locked = result.rows[0]?.locked === true;
    if (!locked) {
      return { skipped: true, reason: "Refresh already running" };
    }
    return await refreshApprovedFeeds(jobId);
  } finally {
    try {
      if (locked) {
        await client.query("SELECT pg_advisory_unlock($1)", [810042]);
      }
    } finally {
      client.release();
    }
  }
}

app.get("/health", async () => {
  await pool.query("SELECT 1");
  return { status: "ok", service: "news" };
});

app.get("/news/categories", async () => {
  const counts = await pool.query<{ category: string; count: string }>(
    `SELECT a.category, COUNT(*)::text AS count
     FROM news_articles a
     JOIN news_sources s ON s.id = a.source_id
     WHERE a.publication_status = 'published'
       AND s.enabled = TRUE
       AND s.rights_approved = TRUE
     GROUP BY a.category`,
  );
  const countMap = new Map(counts.rows.map((r) => [r.category, Number(r.count)]));
  return {
    items: NEWS_CATEGORIES.map((c) => ({
      ...c,
      count: countMap.get(c.id) ?? 0,
    })),
  };
});

app.get("/news/sources", async () => {
  const res = await pool.query(
    `SELECT id, name, website_url AS "websiteUrl", provider_type AS "providerType",
            rights_approved AS "rightsApproved", enabled,
            to_char(last_successful_fetch, 'YYYY-MM-DD HH24:MI') AS "lastSuccessfulFetch"
     FROM news_sources
     ORDER BY rights_approved DESC, name ASC`,
  );
  return { items: res.rows };
});

app.get<{
  Querystring: {
    category?: string;
    q?: string;
    phoneSlug?: string;
    cursorPublishedAt?: string;
    cursorId?: string;
    page?: string;
    pageSize?: string;
  };
}>("/news/articles", async (request, reply) => {
  reply.header("Cache-Control", "no-store");
  const page = Math.max(1, Number(request.query.page ?? 1) || 1);
  const pageSize = Math.min(40, Math.max(1, Number(request.query.pageSize ?? 12) || 12));
  const values: unknown[] = [];
  const conditions = [
    "a.publication_status = 'published'",
    "s.enabled = TRUE",
    "s.rights_approved = TRUE",
  ];

  if (request.query.category) {
    values.push(request.query.category);
    conditions.push(`a.category = $${values.length}`);
  }
  if (request.query.q?.trim()) {
    values.push(`%${request.query.q.trim()}%`);
    conditions.push(`(a.title ILIKE $${values.length} OR (s.allow_excerpt = TRUE AND COALESCE(a.excerpt, '') ILIKE $${values.length}))`);
  }
  if (request.query.phoneSlug?.trim()) {
    values.push(request.query.phoneSlug.trim());
    conditions.push(`EXISTS (SELECT 1 FROM news_phone_references r WHERE r.article_id = a.id AND r.phone_slug = $${values.length})`);
  }
  if (request.query.cursorPublishedAt && request.query.cursorId) {
    values.push(request.query.cursorPublishedAt, request.query.cursorId);
    conditions.push(`(a.published_at, a.id) < ($${values.length - 1}::timestamptz, $${values.length}::uuid)`);
  }

  const where = conditions.join(" AND ");
  const countRes = await pool.query<{ total: string }>(
    `SELECT COUNT(*)::text AS total FROM news_articles a JOIN news_sources s ON s.id = a.source_id WHERE ${where}`,
    values,
  );
  const offset = request.query.cursorPublishedAt ? 0 : (page - 1) * pageSize;
  values.push(pageSize, offset);
  const rows = await pool.query(
    `SELECT a.id, s.name AS "sourceName", s.website_url AS "sourceUrl",
            a.canonical_url AS "canonicalUrl", a.slug, a.title,
            CASE WHEN s.allow_excerpt = TRUE THEN a.excerpt ELSE NULL END AS excerpt,
            a.author,
            CASE WHEN s.allow_thumbnail = TRUE THEN a.image_url ELSE NULL END AS "imageUrl",
            a.category, a.region, a.language,
            to_char(a.published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "publishedAt",
            a.publication_date_verified AS "publicationDateVerified",
            COALESCE((SELECT json_agg(t.name) FROM news_article_tags at2 JOIN news_tags t ON t.id = at2.tag_id WHERE at2.article_id = a.id), '[]'::json) AS tags,
            COALESCE((SELECT json_agg(r.phone_slug) FROM news_phone_references r WHERE r.article_id = a.id), '[]'::json) AS "relatedPhoneSlugs"
     FROM news_articles a
     JOIN news_sources s ON s.id = a.source_id
     WHERE ${where}
     ORDER BY a.published_at DESC NULLS LAST, a.id DESC
     LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values,
  );

  const last = rows.rows[rows.rows.length - 1] as { publishedAt?: string | null; id?: string } | undefined;
  return {
    items: rows.rows,
    page,
    pageSize,
    total: Number(countRes.rows[0]?.total ?? 0),
    nextCursor: last?.publishedAt && last?.id ? { publishedAt: last.publishedAt, id: last.id } : null,
  };
});

app.get<{ Params: { slug: string } }>("/news/articles/:slug", async (request, reply) => {
  reply.header("Cache-Control", "no-store");
  const res = await pool.query(
    `SELECT a.id, s.name AS "sourceName", s.website_url AS "sourceUrl",
            a.canonical_url AS "canonicalUrl", a.slug, a.title,
            CASE WHEN s.allow_excerpt = TRUE THEN a.excerpt ELSE NULL END AS excerpt,
            a.author,
            CASE WHEN s.allow_thumbnail = TRUE THEN a.image_url ELSE NULL END AS "imageUrl",
            a.category, a.region, a.language,
            to_char(a.published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "publishedAt",
            a.publication_date_verified AS "publicationDateVerified",
            COALESCE((SELECT json_agg(t.name) FROM news_article_tags at2 JOIN news_tags t ON t.id = at2.tag_id WHERE at2.article_id = a.id), '[]'::json) AS tags,
            COALESCE((SELECT json_agg(r.phone_slug) FROM news_phone_references r WHERE r.article_id = a.id), '[]'::json) AS "relatedPhoneSlugs"
     FROM news_articles a
     JOIN news_sources s ON s.id = a.source_id
     WHERE a.slug = $1
       AND a.publication_status = 'published'
       AND s.enabled = TRUE
       AND s.rights_approved = TRUE`,
    [request.params.slug],
  );
  if (!res.rowCount) return reply.code(404).send({ error: "Article not found" });
  return res.rows[0];
});

app.get("/news/admin/sources", async (request, reply) => {
  if (!requireNewsAdmin(request, reply)) return;
  const res = await pool.query(
    `SELECT s.*,
            (SELECT COUNT(*)::int FROM news_articles a WHERE a.source_id = s.id) AS article_count
     FROM news_sources s
     ORDER BY s.name ASC`,
  );
  return { items: res.rows };
});

app.patch<{
  Params: { id: string };
  Body: {
    rightsApproved?: boolean;
    enabled?: boolean;
    allowExcerpt?: boolean;
    allowThumbnail?: boolean;
    termsUrl?: string;
    approvalNotes?: string;
    refreshIntervalMinutes?: number;
  };
}>("/news/admin/sources/:id", async (request, reply) => {
  if (!requireNewsAdmin(request, reply)) return;
  const b = request.body ?? {};
  const actorUserId = typeof request.headers["x-user-id"] === "string" ? request.headers["x-user-id"] : null;
  const res = await pool.query(
    `UPDATE news_sources
     SET rights_approved = COALESCE($1, rights_approved),
         enabled = COALESCE($2, enabled),
         allow_excerpt = COALESCE($3, allow_excerpt),
         allow_thumbnail = COALESCE($4, allow_thumbnail),
         terms_url = COALESCE($5, terms_url),
         approval_notes = COALESCE($6, approval_notes),
         refresh_interval_minutes = COALESCE($7, refresh_interval_minutes),
         approved_at = CASE WHEN $1 = TRUE THEN COALESCE(approved_at, NOW()) WHEN $1 = FALSE THEN NULL ELSE approved_at END,
         approved_by = CASE WHEN $1 = TRUE THEN COALESCE($8::uuid, approved_by) ELSE approved_by END
     WHERE id = $9
     RETURNING *`,
    [
      b.rightsApproved ?? null,
      b.enabled ?? null,
      b.allowExcerpt ?? null,
      b.allowThumbnail ?? null,
      b.termsUrl ?? null,
      b.approvalNotes ?? null,
      b.refreshIntervalMinutes ?? null,
      actorUserId,
      request.params.id,
    ],
  );
  if (!res.rowCount) return reply.code(404).send({ error: "Source not found" });
  return res.rows[0];
});

app.post<{ Params: { id: string } }>("/news/admin/sources/:id/test", async (request, reply) => {
  if (!requireNewsAdmin(request, reply)) return;
  const res = await pool.query<ApprovedSourceRecord>("SELECT * FROM news_sources WHERE id = $1", [request.params.id]);
  const src = res.rows[0];
  if (!src) return reply.code(404).send({ error: "Source not found" });
  if (!src.rights_approved || !src.enabled) {
    return reply.code(400).send({ error: "Source must be rights_approved and enabled before testing external feed fetch" });
  }
  const fetched = await fetchApprovedFeed(src);
  return { ok: true, count: fetched.articles.length, notModified: Boolean(fetched.notModified) };
});

app.post("/news/admin/refresh", async (request, reply) => {
  if (!requireNewsAdmin(request, reply)) return;
  const jobRes = await pool.query<{ id: string }>(
    "INSERT INTO news_import_jobs (status) VALUES ('pending') RETURNING id",
  );
  const jobId = jobRes.rows[0]!.id;
  setImmediate(() => {
    runNewsRefreshWithLock(jobId).catch(() => undefined);
  });
  return reply.code(202).send({ jobId, status: "queued" });
});

app.get("/news/admin/jobs", async (request, reply) => {
  if (!requireNewsAdmin(request, reply)) return;
  const res = await pool.query(
    `SELECT id, status, articles_received AS "articlesReceived", articles_inserted AS "articlesInserted",
            error_message AS "errorMessage",
            to_char(created_at, 'YYYY-MM-DD HH24:MI:SS') AS "createdAt",
            to_char(completed_at, 'YYYY-MM-DD HH24:MI:SS') AS "completedAt"
     FROM news_import_jobs
     ORDER BY created_at DESC LIMIT 25`,
  );
  return { items: res.rows };
});

app.post<{
  Body: {
    sourceId?: number;
    title?: string;
    url?: string;
    excerpt?: string;
    category?: string;
    publishedAt?: string;
    relatedPhoneSlugs?: string[];
  };
}>("/news/admin/articles", async (request, reply) => {
  if (!requireNewsAdmin(request, reply)) return;
  const b = request.body ?? {};
  if (!b.sourceId || !b.title?.trim() || !b.url?.trim()) {
    return reply.code(400).send({ error: "sourceId, title, and HTTPS url are required" });
  }
  const sourceCheck = await pool.query<{ rights_approved: boolean; enabled: boolean }>(
    "SELECT rights_approved, enabled FROM news_sources WHERE id = $1",
    [b.sourceId],
  );
  if (!sourceCheck.rowCount || !sourceCheck.rows[0]!.rights_approved || !sourceCheck.rows[0]!.enabled) {
    return reply.code(403).send({ error: "Cannot publish article from an unapproved or disabled publisher" });
  }
  let canonicalUrl: string;
  try {
    canonicalUrl = canonicalizeArticleUrl(b.url);
  } catch (err) {
    return reply.code(400).send({ error: err instanceof Error ? err.message : "Invalid article URL" });
  }
  const category = b.category || classifyArticleCategory(b.title, b.excerpt);
  const slug = createArticleSlug(b.title, canonicalUrl);
  const publishedAt = b.publishedAt && !Number.isNaN(Date.parse(b.publishedAt)) ? new Date(b.publishedAt).toISOString() : null;
  const inserted = await pool.query<{ id: string }>(
    `INSERT INTO news_articles
      (source_id, canonical_url, slug, title, excerpt, category, published_at, publication_date_verified, publication_status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'published')
     RETURNING id`,
    [b.sourceId, canonicalUrl, slug, b.title.trim(), b.excerpt?.trim() ?? null, category, publishedAt, Boolean(publishedAt)],
  );
  const articleId = inserted.rows[0]!.id;
  if (Array.isArray(b.relatedPhoneSlugs)) {
    for (const phoneSlug of b.relatedPhoneSlugs.slice(0, 8)) {
      await pool.query(
        "INSERT INTO news_phone_references (article_id, phone_slug, relevance_score) VALUES ($1, $2, 1.0) ON CONFLICT DO NOTHING",
        [articleId, phoneSlug],
      );
    }
  }
  return reply.code(201).send({ id: articleId, slug });
});

app.addHook("onClose", async () => pool.end());

await initializeDatabase();
const refreshTimer = setInterval(() => {
  runNewsRefreshWithLock().catch(() => undefined);
}, 30 * 60_000);
refreshTimer.unref();

await app.listen({ host: "0.0.0.0", port: Number(process.env.PORT ?? 4004) });
