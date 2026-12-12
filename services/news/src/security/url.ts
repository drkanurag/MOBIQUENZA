import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const PRIVATE_IPV4_RE =
  /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/;

export function isPrivateIpAddress(ip: string): boolean {
  const normalized = ip.toLowerCase().replace(/^\[|\]$/g, "");
  if (normalized === "::1" || normalized === "::") return true;
  if (normalized.startsWith("::ffff:")) {
    return isPrivateIpAddress(normalized.slice(7));
  }
  if (PRIVATE_IPV4_RE.test(normalized)) return true;
  if (/^(fe80:|fc[0-9a-f]{2}:|fd[0-9a-f]{2}:)/i.test(normalized)) return true;
  return false;
}

export function validateExternalHttpsUrl(input: string): URL {
  const url = new URL(input);
  if (url.protocol !== "https:") {
    throw new Error("Only HTTPS URLs are permitted");
  }
  if (url.username || url.password) {
    throw new Error("Embedded credentials in URLs are not permitted");
  }
  const host = url.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "::1" ||
    host === "[::1]" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    isPrivateIpAddress(host)
  ) {
    throw new Error("Private or loopback hosts are blocked");
  }
  return url;
}

export async function assertPublicHostname(hostname: string): Promise<void> {
  if (isIP(hostname)) {
    if (isPrivateIpAddress(hostname)) {
      throw new Error("Private IP destinations are blocked");
    }
    return;
  }
  const records = await lookup(hostname, { all: true });
  if (!records.length) {
    throw new Error("DNS resolution returned no addresses");
  }
  for (const record of records) {
    if (isPrivateIpAddress(record.address)) {
      throw new Error("Resolved destination IP is private or loopback");
    }
  }
}

export function canonicalizeArticleUrl(input: string): string {
  const url = validateExternalHttpsUrl(input);
  const trackingParameters = [
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_content",
    "utm_term",
    "fbclid",
    "gclid",
  ];
  for (const key of trackingParameters) {
    url.searchParams.delete(key);
  }
  url.hash = "";
  return url.toString();
}

export function createArticleSlug(title: string, canonicalUrl: string): string {
  const titleSlug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 90);

  const hash = createHash("sha256")
    .update(canonicalUrl)
    .digest("hex")
    .slice(0, 16);

  return `${titleSlug || "article"}-${hash}`;
}
