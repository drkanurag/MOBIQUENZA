import { XMLParser } from "fast-xml-parser";
import { assertPublicHostname, canonicalizeArticleUrl, validateExternalHttpsUrl } from "../security/url.js";

export interface IncomingNewsArticle {
  externalId?: string;
  title: string;
  url: string;
  excerpt?: string;
  author?: string;
  imageUrl?: string;
  publishedAt: string | null;
  publicationDateVerified: boolean;
}

export interface ApprovedSourceRecord {
  id: number;
  name: string;
  feed_url: string | null;
  rights_approved: boolean;
  enabled: boolean;
  allow_excerpt: boolean;
  allow_thumbnail: boolean;
  etag?: string | null;
  last_modified?: string | null;
}

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  processEntities: false,
  allowBooleanAttributes: false,
  trimValues: true,
});

function stripHtml(text: string): string {
  return text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function asText(val: unknown): string | undefined {
  if (typeof val === "string") return stripHtml(val);
  if (typeof val === "number") return String(val);
  if (val && typeof val === "object" && "#text" in val) {
    const inner = (val as { "#text"?: unknown })["#text"];
    if (typeof inner === "string") return stripHtml(inner);
  }
  return undefined;
}

function extractLink(rawLink: unknown): string | undefined {
  if (typeof rawLink === "string") return rawLink.trim();
  if (Array.isArray(rawLink)) {
    for (const item of rawLink) {
      const found = extractLink(item);
      if (found) return found;
    }
  }
  if (rawLink && typeof rawLink === "object") {
    const obj = rawLink as Record<string, unknown>;
    if (typeof obj["@_href"] === "string") return obj["@_href"].trim();
    if (typeof obj["#text"] === "string") return obj["#text"].trim();
  }
  return undefined;
}

export async function readLimitedBody(response: Response, maxBytes = 2_000_000): Promise<string> {
  if (!response.body) {
    throw new Error("Response body unavailable");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let totalBytes = 0;
  let output = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        throw new Error("Feed response exceeded allowed size");
      }
      output += decoder.decode(value, { stream: true });
    }
    output += decoder.decode();
    return output;
  } finally {
    reader.releaseLock();
  }
}

export function parseRssOrAtomXml(
  xml: string,
  options: { allowExcerpt: boolean; allowThumbnail: boolean },
): IncomingNewsArticle[] {
  const parsed = xmlParser.parse(xml) as Record<string, unknown>;
  const rssItems = (parsed?.rss as { channel?: { item?: unknown } } | undefined)?.channel?.item;
  const atomEntries = (parsed?.feed as { entry?: unknown } | undefined)?.entry;
  const rawList = rssItems ?? atomEntries;
  if (!rawList) {
    throw new Error("Malformed or unsupported RSS/Atom feed XML");
  }

  const entries = (Array.isArray(rawList) ? rawList : [rawList]).slice(0, 40);
  const items: IncomingNewsArticle[] = [];

  for (const entry of entries) {
    if (!entry || typeof entry !== "object") continue;
    const rec = entry as Record<string, unknown>;
    const title = asText(rec.title);
    const link = extractLink(rec.link);
    if (!title || !link) continue;

    let canonicalUrl: string;
    try {
      canonicalUrl = canonicalizeArticleUrl(link);
    } catch {
      continue;
    }

    const publishedRaw = asText(rec.pubDate) ?? asText(rec.published) ?? asText(rec.updated);
    const parsedTime = publishedRaw ? Date.parse(publishedRaw) : Number.NaN;
    const publicationDateVerified = Number.isFinite(parsedTime);
    const publishedAt = publicationDateVerified ? new Date(parsedTime).toISOString() : null;

    const rawExcerpt = asText(rec.description) ?? asText(rec.summary);
    const excerpt = options.allowExcerpt && rawExcerpt ? rawExcerpt.slice(0, 320) : undefined;
    const author =
      asText(rec.author) ??
      asText((rec.author as { name?: unknown } | undefined)?.name) ??
      asText(rec["dc:creator"]);
    const guid = asText(rec.guid) ?? asText(rec.id);

    let imageUrl: string | undefined;
    if (options.allowThumbnail) {
      const mediaObj = (rec["media:content"] ?? rec.enclosure) as Record<string, unknown> | undefined;
      const candidateImg = typeof mediaObj?.["@_url"] === "string" ? mediaObj["@_url"] : undefined;
      if (candidateImg) {
        try {
          imageUrl = validateExternalHttpsUrl(candidateImg).toString();
        } catch {
          imageUrl = undefined;
        }
      }
    }

    const article: IncomingNewsArticle = {
      title: title.slice(0, 240),
      url: canonicalUrl,
      publishedAt,
      publicationDateVerified,
    };
    if (guid) article.externalId = guid;
    if (excerpt) article.excerpt = excerpt;
    if (author) article.author = author.slice(0, 120);
    if (imageUrl) article.imageUrl = imageUrl;
    items.push(article);
  }

  return items;
}

export async function fetchApprovedFeed(
  source: ApprovedSourceRecord,
): Promise<{ articles: IncomingNewsArticle[]; notModified?: boolean; etag?: string | null; lastModified?: string | null }> {
  if (!source.rights_approved || !source.enabled || !source.feed_url) {
    return { articles: [] };
  }
  const url = validateExternalHttpsUrl(source.feed_url);
  await assertPublicHostname(url.hostname);

  const headers: Record<string, string> = {
    Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml",
    "User-Agent": "MOBIQUENZA-NewsReader/1.0 (+https://mobiquenza.in)",
  };
  if (source.etag) headers["If-None-Match"] = source.etag;
  if (source.last_modified) headers["If-Modified-Since"] = source.last_modified;

  const response = await fetch(url, {
    method: "GET",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
    headers,
  });

  if (response.status === 304) {
    return { articles: [], notModified: true, etag: source.etag ?? null, lastModified: source.last_modified ?? null };
  }
  if (!response.ok) {
    throw new Error(`Feed fetch failed (${response.status}) for ${source.name}`);
  }
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType && !/(xml|rss|atom|text\/plain)/i.test(contentType)) {
    throw new Error(`Unexpected feed content-type: ${contentType}`);
  }

  const xml = await readLimitedBody(response, 2_000_000);
  const articles = parseRssOrAtomXml(xml, {
    allowExcerpt: source.allow_excerpt,
    allowThumbnail: source.allow_thumbnail,
  });
  return {
    articles,
    etag: response.headers.get("etag"),
    lastModified: response.headers.get("last-modified"),
  };
}
