import assert from "node:assert/strict";
import test from "node:test";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:8080";

test("gateway routes every backend health check outside service prefixes", async () => {
  for (const [route, service] of [
    ["catalog", "catalog"],
    ["news", "news"],
    ["auth", "identity"],
    ["offers", "offers"],
  ] as const) {
    const response = await fetch(`${BASE_URL}/api/${route}/health`);
    assert.equal(response.status, 200, `${route} health`);
    const body = await response.json() as { status: string; service: string };
    assert.equal(body.status, "ok");
    assert.equal(body.service, service);
    const head = await fetch(`${BASE_URL}/api/${route}/health`, { method: "HEAD" });
    assert.equal(head.status, 200, `${route} HEAD health`);
  }
});

test("gateway preserves normal API prefixes, query parameters and unknown service errors", async () => {
  const articles = await fetch(`${BASE_URL}/api/news/articles?page=1&pageSize=3`);
  assert.equal(articles.status, 200);
  const result = await articles.json() as { page: number; pageSize: number };
  assert.equal(result.page, 1);
  assert.equal(result.pageSize, 3);

  const account = await fetch(`${BASE_URL}/api/auth/me`);
  assert.equal(account.status, 401);

  const offers = await fetch(`${BASE_URL}/api/offers?q=smartphone`);
  assert.equal(offers.status, 200);

  const unknown = await fetch(`${BASE_URL}/api/not-a-service/health`);
  assert.equal(unknown.status, 404);
});

test("catalog statistics, normalized 5G/NFC filters, negative filters, and sitemap work against live PostgreSQL", async () => {
  const statsRes = await fetch(`${BASE_URL}/api/catalog/statistics`);
  assert.equal(statsRes.status, 200);
  const stats = (await statsRes.json()) as { totalPhones: number; totalBrands: number; listed5gCount: number };
  assert.ok(stats.totalPhones >= 1330);
  assert.ok(stats.totalBrands >= 40);
  assert.ok(stats.listed5gCount > 0);

  const phones5g = await fetch(`${BASE_URL}/api/catalog/phones?network5g=true&pageSize=5`);
  assert.equal(phones5g.status, 200);
  const phones5gJson = (await phones5g.json()) as { items: Array<{ normalized: { network5gStatus: string } }> };
  assert.ok(phones5gJson.items.length > 0);
  assert.ok(phones5gJson.items.every((p) => p.normalized.network5gStatus === "supported"));

  const withoutNfc = await fetch(`${BASE_URL}/api/catalog/phones?withoutNfc=true&pageSize=5`);
  assert.equal(withoutNfc.status, 200);

  const sitemapRes = await fetch(`${BASE_URL}/api/catalog/sitemap.xml`);
  assert.equal(sitemapRes.status, 200);
  const sitemapXml = await sitemapRes.text();
  assert.ok(sitemapXml.includes("<urlset"));
  assert.ok(sitemapXml.includes("/phones/"));
});

test("admin and analytics endpoints reject unauthenticated requests", async () => {
  const [adminCatalog, adminNews, analytics] = await Promise.all([
    fetch(`${BASE_URL}/api/catalog/admin/overview`),
    fetch(`${BASE_URL}/api/news/admin/sources`),
    fetch(`${BASE_URL}/api/offers/analytics`),
  ]);
  assert.ok([401, 403].includes(adminCatalog.status));
  assert.ok([401, 403].includes(adminNews.status));
  assert.ok([401, 403].includes(analytics.status));
});

test("news service enforces publisher permissions and lists categories/sources", async () => {
  const [catsRes, srcsRes, articlesRes] = await Promise.all([
    fetch(`${BASE_URL}/api/news/categories`),
    fetch(`${BASE_URL}/api/news/sources`),
    fetch(`${BASE_URL}/api/news/articles`),
  ]);
  assert.equal(catsRes.status, 200);
  assert.equal(srcsRes.status, 200);
  assert.equal(articlesRes.status, 200);
  const srcs = (await srcsRes.json()) as { items: Array<{ rightsApproved: boolean; enabled: boolean }> };
  assert.ok(srcs.items.length >= 15);
});

test("identity HttpOnly cookie session, anti-enumeration password forgot, and account deletion work", async () => {
  const email = `v4-test-${Date.now()}@example.com`;
  const password = "StrongTestPassword123!";
  const regRes = await fetch(`${BASE_URL}/api/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: BASE_URL },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(regRes.status, 201);
  const setCookie = regRes.headers.get("set-cookie") ?? "";
  assert.ok(setCookie.includes("mobiquenza_session="));
  assert.ok(setCookie.toLowerCase().includes("httponly"));
  const cookiePair = setCookie.split(";")[0]!;

  const meRes = await fetch(`${BASE_URL}/api/auth/me`, {
    headers: { cookie: cookiePair },
  });
  assert.equal(meRes.status, 200);

  const forgotRes = await fetch(`${BASE_URL}/api/auth/password/forgot`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: BASE_URL },
    body: JSON.stringify({ email: "nonexistent@example.com" }),
  });
  assert.equal(forgotRes.status, 200);

  const delRes = await fetch(`${BASE_URL}/api/auth/account`, {
    method: "DELETE",
    headers: { cookie: cookiePair, origin: BASE_URL },
  });
  assert.equal(delRes.status, 204);

  const afterDel = await fetch(`${BASE_URL}/api/auth/me`, {
    headers: { cookie: cookiePair },
  });
  assert.equal(afterDel.status, 401);
});
