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
  const isNotEstablished =
    /\bdiscontinued\s+status\s+not\s+established\b/i.test(status) ||
    /\bnot\s+discontinued\b/i.test(status);
  if (!isNotEstablished && /\bdiscontinued\b/i.test(status)) return "discontinued";
  if (evidence.includes("rumored") || status.includes("rumored")) return "rumored";
  if (evidence.includes("announced") && !status.includes("available")) return "announced";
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

export function normalizeBooleanFeature(raw?: string | null): SupportStatus {
  if (!raw?.trim()) return "unknown";
  const value = raw.trim().toLowerCase();
  if (/^(not specified|unknown|n\/a|na|tbd|unspecified|not established)$/i.test(value)) {
    return "unknown";
  }

  const negative =
    /\b(not supported|not available|unsupported|not included|does not support|no support|absent)\b/i.test(value) ||
    /^(no|none|false|absent)$/i.test(value);

  const withoutNegatedPhrases = value.replace(
    /\b(not supported|not available|unsupported|not included|does not support|no support)\b/gi,
    "",
  );
  const positive =
    /^(yes|true|supported|available|included)$/i.test(value) ||
    /\b(yes|supported|available|included)\b/i.test(withoutNegatedPhrases);

  if (negative && positive) return "unknown";
  if (negative) return "not_supported";
  if (positive) return "supported";
  return "unknown";
}

export function normalizeNfc(raw?: string | null): SupportStatus {
  const base = normalizeBooleanFeature(raw);
  if (base !== "unknown") return base;
  if (!raw?.trim()) return "unknown";
  const v = raw.toLowerCase();
  if (/\b(nfc|google pay|tap to pay|market\/region dependent)\b/i.test(v) && !/\bno\b/i.test(v)) {
    return "supported";
  }
  return "unknown";
}

export function normalizeEsim(raw?: string | null): SupportStatus {
  const base = normalizeBooleanFeature(raw);
  if (base !== "unknown") return base;
  if (!raw?.trim()) return "unknown";
  const v = raw.toLowerCase();
  if (/\besim\b/i.test(v) && !/\b(no esim|not supported|unsupported)\b/i.test(v)) {
    return "supported";
  }
  return "unknown";
}

export function normalizeWirelessCharging(raw?: string | null): SupportStatus {
  const base = normalizeBooleanFeature(raw);
  if (base !== "unknown") return base;
  if (!raw?.trim()) return "unknown";
  if (/\b\d+\s*w\b|\bmagsafe\b|\bqi2?\b|\bwireless\b/i.test(raw)) return "supported";
  return "unknown";
}

export function normalizeReverseCharging(raw?: string | null): SupportStatus {
  const base = normalizeBooleanFeature(raw);
  if (base !== "unknown") return base;
  if (!raw?.trim()) return "unknown";
  if (/\b(reverse|powershare|wireless|wired|\d+\s*w)\b/i.test(raw)) return "supported";
  return "unknown";
}

export function normalizeHeadphoneJack(raw?: string | null): SupportStatus {
  const base = normalizeBooleanFeature(raw);
  if (base !== "unknown") return base;
  if (!raw?.trim()) return "unknown";
  if (/\b3\.5\s*mm\b/i.test(raw) && !/\bno\b/i.test(raw)) return "supported";
  return "unknown";
}

export function normalizeExpandableStorage(raw?: string | null): SupportStatus {
  const base = normalizeBooleanFeature(raw);
  if (base !== "unknown") return base;
  if (!raw?.trim()) return "unknown";
  if (/\b(microsd|sdxc|dedicated slot|shared sim slot)\b/i.test(raw)) return "supported";
  return "unknown";
}

export function normalizeOis(raw?: string | null): SupportStatus {
  const base = normalizeBooleanFeature(raw);
  if (base !== "unknown") return base;
  if (!raw?.trim()) return "unknown";
  if (/\bois\b/i.test(raw) && !/\bno\s+ois\b/i.test(raw)) return "supported";
  return "unknown";
}

export function normalizeWaterResistance(raw?: string | null): SupportStatus {
  const base = normalizeBooleanFeature(raw);
  if (base !== "unknown") return base;
  if (!raw?.trim()) return "unknown";
  if (/\bip\d{2}[a-z]?\b|\bwater\s+resistant\b|\bsplash\b/i.test(raw)) return "supported";
  return "unknown";
}

export function normalizeUsbConnector(raw?: string | null): string | null {
  if (!raw?.trim()) return null;
  const v = raw.toLowerCase();
  if (v.includes("type-c") || v.includes("usb-c")) return "USB-C";
  if (v.includes("lightning")) return "Lightning";
  if (v.includes("microusb") || v.includes("micro-usb")) return "Micro-USB";
  return null;
}

export function normalizeDisplayTech(raw?: string | null): string | null {
  if (!raw?.trim()) return null;
  const v = raw.toLowerCase();
  if (v.includes("ltpo") && (v.includes("amoled") || v.includes("oled"))) return "LTPO AMOLED";
  if (v.includes("super amoled")) return "Super AMOLED";
  if (v.includes("amoled")) return "AMOLED";
  if (v.includes("poled") || v.includes("p-oled")) return "P-OLED";
  if (v.includes("oled")) return "OLED";
  if (v.includes("ips")) return "IPS LCD";
  if (v.includes("lcd") || v.includes("pls") || v.includes("tft")) return "LCD";
  return null;
}

export function normalizeChargingProtocol(raw?: string | null): string | null {
  if (!raw?.trim()) return null;
  const matches: string[] = [];
  if (/\bpd\b|\bpower delivery\b/i.test(raw)) matches.push("USB PD");
  if (/\bpps\b/i.test(raw)) matches.push("PPS");
  if (/\bsupervooc\b|\bvooc\b/i.test(raw)) matches.push("SuperVOOC");
  if (/\bhypercharge\b/i.test(raw)) matches.push("HyperCharge");
  if (/\bqc\d|\bquick charge\b/i.test(raw)) matches.push("Quick Charge");
  if (/\bmagsafe\b/i.test(raw)) matches.push("MagSafe");
  if (/\bqi2?\b/i.test(raw)) matches.push("Qi");
  return matches.length > 0 ? matches.join(" / ") : null;
}
