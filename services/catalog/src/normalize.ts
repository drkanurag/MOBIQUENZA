export type SupportStatus = "supported" | "not_supported" | "unknown";

export type PriceType =
  | "official_launch"
  | "historical_catalogue"
  | "current_retailer"
  | "manufacturer_retail"
  | "discounted"
  | "refurbished"
  | "unknown";

export type ProductLifecycle =
  | "rumored"
  | "announced"
  | "upcoming"
  | "launched"
  | "discontinued"
  | "unknown";

export type RetailAvailability =
  | "in_stock"
  | "out_of_stock"
  | "preorder"
  | "unknown";

const BAND_5G_RE =
  /\bn(?:1|2|3|5|7|8|12|14|18|20|25|26|28|29|30|38|40|41|48|66|70|71|75|76|77|78|79|257|258|260|261)\b/i;

export function normalize5G(
  networkSupport?: string,
  bands?: string,
  fallbackTechnology?: string,
): SupportStatus {
  const text = networkSupport?.trim() ?? "";
  const bandsText = bands?.trim() ?? "";
  const techText = fallbackTechnology?.trim() ?? "";

  const negative =
    /5g\s*:\s*[^,;]*(?:not\s+supported|not\s+available|unsupported|\bno\b)/i.test(text) ||
    /^no[\s,;-]*5g\b/i.test(text) ||
    /\bno\s+5g\b/i.test(text) ||
    /^no$/i.test(text);

  const positive =
    /5g\s*:\s*(?:supported|available|\byes\b)/i.test(text) ||
    /^yes$/i.test(text) ||
    (!/5g\s*:/i.test(text) && /\b5g\b/i.test(text)) ||
    /\b5g\b/i.test(techText);

  const validBands = BAND_5G_RE.test(bandsText);

  if (negative && validBands) return "unknown";
  if (negative) return "not_supported";
  if (positive || validBands) return "supported";

  return "unknown";
}

export function parseRamGb(raw?: string): number | null {
  if (!raw) return null;
  let maxGb: number | null = null;
  for (const match of raw.matchAll(/(\d+(?:\.\d+)?)\s*(TB|GB)/gi)) {
    const num = Number(match[1]);
    if (!Number.isFinite(num) || num <= 0 || num > 128) continue;
    const gb = match[2]!.toUpperCase() === "TB" ? num * 1024 : num;
    if (maxGb === null || gb > maxGb) maxGb = Math.round(gb);
  }
  return maxGb;
}

export function parseStorageGb(raw?: string): number | null {
  if (!raw) return null;
  let maxGb: number | null = null;
  for (const match of raw.matchAll(/(\d+(?:\.\d+)?)\s*(TB|GB)/gi)) {
    const num = Number(match[1]);
    if (!Number.isFinite(num) || num <= 0) continue;
    const gb = match[2]!.toUpperCase() === "TB" ? num * 1024 : num;
    if (maxGb === null || gb > maxGb) maxGb = Math.round(gb);
  }
  return maxGb;
}

export function parseBatteryMah(raw?: string): number | null {
  if (!raw) return null;
  const match = raw.match(/(\d{3,5})/);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isInteger(value) && value >= 500 && value <= 30000 ? value : null;
}

export function parseRefreshRateHz(raw?: string): number | null {
  if (!raw) return null;
  let maxHz: number | null = null;
  for (const match of raw.matchAll(/(\d{2,3})\s*(?:Hz)?/gi)) {
    const hz = Number(match[1]);
    if (Number.isInteger(hz) && hz >= 30 && hz <= 360) {
      if (maxHz === null || hz > maxHz) maxHz = hz;
    }
  }
  return maxHz;
}

export function parseDisplayInches(raw?: string): number | null {
  if (!raw) return null;
  const match = raw.match(/(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const inches = Number(match[1]);
  return Number.isFinite(inches) && inches >= 2 && inches <= 15 ? Number(inches.toFixed(2)) : null;
}

export function parseChargingWatts(raw?: string): number | null {
  if (!raw) return null;
  let maxW: number | null = null;
  for (const match of raw.matchAll(/(\d+(?:\.\d+)?)\s*W\b/gi)) {
    const watts = Number(match[1]);
    if (Number.isFinite(watts) && watts > 0 && watts <= 500) {
      if (maxW === null || watts > maxW) maxW = Math.round(watts);
    }
  }
  return maxW;
}

export function parseWeightGrams(raw?: string): number | null {
  if (!raw) return null;
  const match = raw.match(/(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const grams = Number(match[1]);
  return Number.isFinite(grams) && grams >= 40 && grams <= 1500 ? Number(grams.toFixed(2)) : null;
}

export function normalizePriceType(
  priceInr: number | null,
  priceBasis?: string,
  priceInformation?: string,
): PriceType {
  if (priceInr === null) return "unknown";
  const basis = (priceBasis ?? "").toLowerCase();
  const info = (priceInformation ?? "").toLowerCase();
  if (basis.includes("launch price") || info.includes("launch")) return "official_launch";
  if (basis.includes("refurbished") || info.includes("refurbished")) return "refurbished";
  if (basis.includes("catalogued") || basis.includes("historical") || basis.includes("catalogue")) {
    return "historical_catalogue";
  }
  if (basis.includes("manufacturer")) return "manufacturer_retail";
  return "historical_catalogue";
}

export function normalizeLifecycle(
  launchYear: number,
  launchDate?: string | null,
  launchEvidence?: string | null,
  availabilityStatus?: string | null,
): ProductLifecycle {
  const status = (availabilityStatus ?? "").toLowerCase();
  const evidence = (launchEvidence ?? "").toLowerCase();
  if (status.includes("discontinued")) return "discontinued";
  if (evidence.includes("rumored")) return "rumored";
  if (evidence.includes("upcoming") || status.includes("upcoming")) return "upcoming";

  const todayIso = new Date().toISOString().slice(0, 10);
  if (launchDate && launchDate > todayIso) return "upcoming";
  if (launchYear > new Date().getUTCFullYear()) return "upcoming";
  if (launchDate || launchYear >= 2022) return "launched";
  return "unknown";
}

export function normalizeRetailAvailability(availabilityStatus?: string | null): RetailAvailability {
  const status = (availabilityStatus ?? "").toLowerCase();
  if (status.includes("in stock")) return "in_stock";
  if (status.includes("out of stock")) return "out_of_stock";
  if (status.includes("preorder") || status.includes("pre-order")) return "preorder";
  return "unknown";
}
