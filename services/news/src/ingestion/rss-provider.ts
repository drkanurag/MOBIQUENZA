import { canonicalizeArticleUrl, validateExternalHttpsUrl } from "../security/url.js";

export interface IncomingNewsArticle {
  externalId?: string;
  title: string;
  url: string;
  excerpt?: string;
  author?: string;
  imageUrl?: string;
  publishedAt: string;
}

export interface ApprovedSourceRecord {
  id: number;
  name: string;
  feed_url: string | null;
  rights_approved: boolean;
  enabled: boolean;
  allow_excerpt: boolean;
  allow_thumbnail: boolean;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTag(block: string, tagName: string): string | undefined {
  const re = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const match = block.match(re);
  return match ? decodeXmlEntities(match[1] ?? "") : undefined;
}

export function parseRssOrAtomXml(xml: string, options: { allowExcerpt: boolean; allowThumbnail: boolean }): IncomingNewsArticle[] {
  const items: IncomingNewsArticle[] = [];
  const itemMatches = xml.match(/<(item|entry)\b[\s\S]*?<\/\1>/gi) ?? [];

  for (const block of itemMatches.slice(0, 40)) {
    const title = extractTag(block, "title");
    let link = extractTag(block, "link");
    if (!link) {
      const atomLink = block.match(/<link[^>]+href=["']([^"']+)["']/i);
      if (atomLink?.[1]) link = atomLink[1];
    }
    if (!title || !link) continue;

    let canonicalUrl: string;
    try {
      canonicalUrl = canonicalizeArticleUrl(link);
    } catch {
      continue;
    }

    const publishedRaw =
      extractTag(block, "pubDate") ??
      extractTag(block, "published") ??
      extractTag(block, "updated");
    const publishedAt = publishedRaw && !Number.isNaN(Date.parse(publishedRaw))
      ? new Date(publishedRaw).toISOString()
      : new Date().toISOString();

    const rawExcerpt = extractTag(block, "description") ?? extractTag(block, "summary");
    const excerpt = options.allowExcerpt && rawExcerpt ? rawExcerpt.slice(0, 320) : undefined;
    const author = extractTag(block, "author") ?? extractTag(block, "dc:creator");
    const guid = extractTag(block, "guid") ?? extractTag(block, "id");

    let imageUrl: string | undefined;
    if (options.allowThumbnail) {
      const mediaMatch = block.match(/<(?:media:content|enclosure)[^>]+url=["']([^"']+)["']/i);
      if (mediaMatch?.[1]) {
        try {
          imageUrl = validateExternalHttpsUrl(mediaMatch[1]).toString();
        } catch {
          imageUrl = undefined;
        }
      }
    }

    const article: IncomingNewsArticle = {
      title: title.slice(0, 240),
      url: canonicalUrl,
      publishedAt,
    };
    if (guid) article.externalId = guid;
    if (excerpt) article.excerpt = excerpt;
    if (author) article.author = author.slice(0, 120);
    if (imageUrl) article.imageUrl = imageUrl;
    items.push(article);
  }

  return items;
}

export async function fetchApprovedFeed(source: ApprovedSourceRecord): Promise<IncomingNewsArticle[]> {
  if (!source.rights_approved || !source.enabled || !source.feed_url) {
    return [];
  }
  const url = validateExternalHttpsUrl(source.feed_url);
  const res = await fetch(url, {
    method: "GET",
    redirect: "manual",
    signal: AbortSignal.timeout(8000),
    headers: { "User-Agent": "MOBIQUENZA-NewsBot/1.0 (+https://mobiquenza.in)" },
  });
  if (!res.ok) {
    throw new Error(`Feed fetch failed (${res.status}) for ${source.name}`);
  }
  const xml = await res.text();
  return parseRssOrAtomXml(xml, {
    allowExcerpt: source.allow_excerpt,
    allowThumbnail: source.allow_thumbnail,
  });
}
