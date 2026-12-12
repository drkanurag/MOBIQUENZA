const PRIVATE_IPV4_RE =
  /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.)/;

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
    PRIVATE_IPV4_RE.test(host) ||
    /^fe80:/i.test(host) ||
    /^fc00:|^fd/i.test(host)
  ) {
    throw new Error("Private or loopback hosts are blocked");
  }
  return url;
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
