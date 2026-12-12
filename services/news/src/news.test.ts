import assert from "node:assert/strict";
import test from "node:test";
import { fetchApprovedFeed, parseRssOrAtomXml, readLimitedBody } from "./ingestion/rss-provider.js";
import { canonicalizeArticleUrl, createArticleSlug, validateExternalHttpsUrl } from "./security/url.js";

test("canonicalizeArticleUrl strips tracking parameters and blocks non-HTTPS", () => {
  const clean = canonicalizeArticleUrl(
    "https://example.com/news/pixel-10?utm_source=x&fbclid=abc&page=2#comments",
  );
  assert.equal(clean, "https://example.com/news/pixel-10?page=2");
  assert.throws(() => canonicalizeArticleUrl("http://example.com/insecure"));
  assert.throws(() => canonicalizeArticleUrl("https://user:pass@example.com/auth"));
});

test("validateExternalHttpsUrl blocks localhost and private/metadata IPs (SSRF protection)", () => {
  assert.throws(() => validateExternalHttpsUrl("https://localhost/feed"));
  assert.throws(() => validateExternalHttpsUrl("https://127.0.0.1/feed"));
  assert.throws(() => validateExternalHttpsUrl("https://169.254.169.254/latest/meta-data"));
  assert.throws(() => validateExternalHttpsUrl("https://192.168.1.1/feed"));
  assert.throws(() => validateExternalHttpsUrl("https://10.0.0.5/feed"));
  assert.throws(() => validateExternalHttpsUrl("https://[::1]/feed"));
});

test("createArticleSlug uses collision-resistant SHA-256 suffix", () => {
  const s1 = createArticleSlug("Snapdragon 8 Elite", "https://example.com/a");
  const s2 = createArticleSlug("Snapdragon 8 Elite", "https://example.com/b");
  assert.notEqual(s1, s2);
  assert.match(s1, /^snapdragon-8-elite-[0-9a-f]{16}$/);
});

test("parseRssOrAtomXml respects allowExcerpt/allowThumbnail and missing publication dates", () => {
  const sampleXml = `
    <rss><channel><item>
      <title>Snapdragon 8 Elite launches</title>
      <link>https://example.com/snapdragon?utm_medium=rss</link>
      <description><![CDATA[New flagship SoC announced.]]></description>
      <enclosure url="https://example.com/thumb.jpg" />
    </item></channel></rss>
  `;
  const restricted = parseRssOrAtomXml(sampleXml, { allowExcerpt: false, allowThumbnail: false });
  assert.equal(restricted.length, 1);
  assert.equal(restricted[0]?.url, "https://example.com/snapdragon");
  assert.equal(restricted[0]?.excerpt, undefined);
  assert.equal(restricted[0]?.imageUrl, undefined);
  assert.equal(restricted[0]?.publishedAt, null);
  assert.equal(restricted[0]?.publicationDateVerified, false);

  const allowed = parseRssOrAtomXml(sampleXml, { allowExcerpt: true, allowThumbnail: true });
  assert.equal(allowed[0]?.excerpt, "New flagship SoC announced.");
  assert.equal(allowed[0]?.imageUrl, "https://example.com/thumb.jpg");
});

test("parseRssOrAtomXml rejects malformed non-RSS/Atom XML", () => {
  assert.throws(() => parseRssOrAtomXml("<html><body>Not a feed</body></html>", { allowExcerpt: false, allowThumbnail: false }));
});

test("readLimitedBody aborts oversized feeds", async () => {
  const bigChunk = new Uint8Array(1024 * 64).fill(65);
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(bigChunk);
      controller.enqueue(bigChunk);
      controller.close();
    },
  });
  const fakeResponse = new Response(stream);
  await assert.rejects(() => readLimitedBody(fakeResponse, 100_000), /exceeded allowed size/i);
});

test("fetchApprovedFeed returns empty when rights_approved or enabled is false", async () => {
  const res = await fetchApprovedFeed({
    id: 1,
    name: "Unapproved Source",
    feed_url: "https://example.com/feed.xml",
    rights_approved: false,
    enabled: true,
    allow_excerpt: false,
    allow_thumbnail: false,
  });
  assert.deepEqual(res.articles, []);
});
