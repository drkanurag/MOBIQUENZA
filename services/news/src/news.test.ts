import assert from "node:assert/strict";
import test from "node:test";
import { parseRssOrAtomXml, fetchApprovedFeed } from "./ingestion/rss-provider.js";
import { canonicalizeArticleUrl, validateExternalHttpsUrl } from "./security/url.js";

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
});

test("parseRssOrAtomXml respects allowExcerpt and allowThumbnail", () => {
  const sampleXml = `
    <rss><channel><item>
      <title>Snapdragon 8 Elite launches</title>
      <link>https://example.com/snapdragon?utm_medium=rss</link>
      <description><![CDATA[New flagship SoC announced.]]></description>
      <pubDate>Mon, 01 Dec 2025 10:00:00 GMT</pubDate>
      <enclosure url="https://example.com/thumb.jpg" />
    </item></channel></rss>
  `;
  const restricted = parseRssOrAtomXml(sampleXml, { allowExcerpt: false, allowThumbnail: false });
  assert.equal(restricted.length, 1);
  assert.equal(restricted[0]?.url, "https://example.com/snapdragon");
  assert.equal(restricted[0]?.excerpt, undefined);
  assert.equal(restricted[0]?.imageUrl, undefined);

  const allowed = parseRssOrAtomXml(sampleXml, { allowExcerpt: true, allowThumbnail: true });
  assert.equal(allowed[0]?.excerpt, "New flagship SoC announced.");
  assert.equal(allowed[0]?.imageUrl, "https://example.com/thumb.jpg");
});

test("fetchApprovedFeed returns empty array when rights_approved or enabled is false", async () => {
  const items = await fetchApprovedFeed({
    id: 1,
    name: "Unapproved Source",
    feed_url: "https://example.com/feed.xml",
    rights_approved: false,
    enabled: true,
    allow_excerpt: false,
    allow_thumbnail: false,
  });
  assert.deepEqual(items, []);
});
