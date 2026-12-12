export type Factor = "performance" | "camera" | "battery" | "display" | "value" | "software";

export type Weights = Record<Factor, number>;
export type Scores = Partial<Record<Factor, number>>;

export type UsageProfile = "balanced" | "gaming" | "camera" | "battery" | "compact" | "value";

export const profileWeights: Record<UsageProfile, Weights> = {
  balanced: { performance: 0.20, camera: 0.20, battery: 0.20, display: 0.15, value: 0.15, software: 0.10 },
  gaming: { performance: 0.35, camera: 0.05, battery: 0.20, display: 0.15, value: 0.15, software: 0.10 },
  camera: { performance: 0.15, camera: 0.35, battery: 0.15, display: 0.15, value: 0.10, software: 0.10 },
  battery: { performance: 0.10, camera: 0.10, battery: 0.40, display: 0.15, value: 0.15, software: 0.10 },
  compact: { performance: 0.20, camera: 0.20, battery: 0.15, display: 0.20, value: 0.15, software: 0.10 },
  value: { performance: 0.20, camera: 0.15, battery: 0.20, display: 0.15, value: 0.20, software: 0.10 },
};

export function calculateMatch(scores: Scores, weights: Weights): { match: number | null; confidence: number } {
  let weightedScore = 0;
  let knownWeight = 0;
  let totalWeight = 0;

  for (const factor of Object.keys(weights) as Factor[]) {
    const weight = weights[factor];
    const score = scores[factor];
    totalWeight += weight;

    if (typeof score !== "number" || !Number.isFinite(score)) continue;

    const boundedScore = Math.min(100, Math.max(0, score));
    weightedScore += boundedScore * weight;
    knownWeight += weight;
  }

  const confidence = totalWeight > 0 ? knownWeight / totalWeight : 0;
  return {
    match: knownWeight > 0 && confidence >= 0.65 ? Math.round(weightedScore / knownWeight) : null,
    confidence: Math.round(confidence * 100),
  };
}

export type ScorablePhone = {
  slug: string;
  brand: string;
  model: string;
  releaseYear: number;
  priceInr: number | null;
  ramMaxGb: number | null;
  storageMaxGb: number | null;
  batteryMah: number | null;
  refreshRateHz: number | null;
  displayInches: number | null;
  wiredChargingW: number | null;
  network5gStatus: string;
  attributes: Record<string, string>;
};

export function scorePhoneFactors(phone: ScorablePhone, budgetMax?: number): {
  scores: Scores;
  reasons: string[];
  disadvantages: string[];
} {
  const scores: Scores = {};
  const reasons: string[] = [];
  const disadvantages: string[] = [];

  // Performance (from RAM + chipset tier hints, never fabricated)
  if (phone.ramMaxGb !== null || phone.attributes.chipset) {
    let perf = 45;
    if (phone.ramMaxGb !== null) {
      if (phone.ramMaxGb >= 12) perf += 25;
      else if (phone.ramMaxGb >= 8) perf += 18;
      else if (phone.ramMaxGb >= 6) perf += 10;
    }
    const chip = (phone.attributes.chipset ?? "").toLowerCase();
    if (/snapdragon 8|dimensity 9\d{3}|apple a1[789]|tensor g[45]/.test(chip)) {
      perf += 28;
      reasons.push(`Flagship-tier processor (${phone.attributes.chipset})`);
    } else if (/snapdragon 7|dimensity 8\d{3}|dimensity 7\d{3}|apple a1[56]/.test(chip)) {
      perf += 18;
      reasons.push(`Upper-midrange chipset (${phone.attributes.chipset})`);
    } else if (chip) {
      perf += 10;
    }
    scores.performance = Math.min(100, perf);
  }

  // Camera (from rear_cameras + OIS/telephoto mentions)
  if (phone.attributes.rear_cameras) {
    let cam = 55;
    const camText = phone.attributes.rear_cameras.toLowerCase();
    if (/ois|optical/i.test(camText)) cam += 15;
    if (/\+/.test(camText)) cam += 10;
    if (/200\s*mp|50\s*mp/i.test(camText)) cam += 10;
    scores.camera = Math.min(100, cam);
  }

  // Battery (from normalized batteryMah + wiredChargingW)
  if (phone.batteryMah !== null) {
    let bat = 40;
    if (phone.batteryMah >= 6000) {
      bat += 40;
      reasons.push(`High-capacity ${phone.batteryMah.toLocaleString()} mAh battery`);
    } else if (phone.batteryMah >= 5000) {
      bat += 30;
    } else if (phone.batteryMah >= 4500) {
      bat += 20;
    } else {
      bat += 10;
      disadvantages.push(`Smaller ${phone.batteryMah.toLocaleString()} mAh battery capacity`);
    }
    if (phone.wiredChargingW !== null && phone.wiredChargingW >= 45) {
      bat += 15;
      reasons.push(`Fast ${phone.wiredChargingW}W wired charging`);
    }
    scores.battery = Math.min(100, bat);
  }

  // Display (from refreshRateHz + AMOLED/OLED presence)
  if (phone.refreshRateHz !== null || phone.attributes.display_type) {
    let disp = 45;
    const dt = (phone.attributes.display_type ?? "").toLowerCase();
    if (/amoled|oled|ltpo/i.test(dt)) {
      disp += 25;
      reasons.push(`${phone.attributes.display_type} panel`);
    } else if (dt) {
      disp += 10;
    }
    if (phone.refreshRateHz !== null) {
      if (phone.refreshRateHz >= 120) disp += 25;
      else if (phone.refreshRateHz >= 90) disp += 15;
      else disp += 5;
    }
    scores.display = Math.min(100, disp);
  }

  // Value (only scored when priceInr is known)
  if (phone.priceInr !== null) {
    let val = 60;
    if (budgetMax && phone.priceInr <= budgetMax * 0.85) val += 20;
    else if (budgetMax && phone.priceInr <= budgetMax) val += 10;
    if (phone.ramMaxGb !== null && phone.ramMaxGb >= 8 && phone.priceInr <= 25000) val += 15;
    scores.value = Math.min(100, val);
  } else {
    disadvantages.push("INR price is not confirmed in the catalog");
  }

  // Software (from releaseYear + os_updates)
  let sw = 50;
  if (phone.releaseYear >= 2025) sw += 20;
  else if (phone.releaseYear >= 2024) sw += 12;
  else if (phone.releaseYear <= 2022) {
    sw -= 15;
    disadvantages.push(`Older ${phone.releaseYear} release — verify remaining OS/security support`);
  }
  if (phone.attributes.os_updates) {
    const m = phone.attributes.os_updates.match(/(\d+)/);
    if (m && Number(m[1]) >= 4) {
      sw += 25;
      reasons.push(`Documented ${phone.attributes.os_updates}`);
    } else if (m && Number(m[1]) >= 2) {
      sw += 15;
    }
  }
  scores.software = Math.min(100, Math.max(0, sw));

  if (phone.network5gStatus === "not_supported") {
    disadvantages.push("4G-only device (5G not supported)");
  }

  return { scores, reasons, disadvantages };
}

export type ParsedNaturalQuery = {
  q?: string;
  brand?: string;
  priceMax?: number;
  priceMin?: number;
  batteryMin?: number;
  ramMin?: number;
  refreshRateMin?: number;
  network5g?: boolean;
  os?: "android" | "ios";
  wirelessCharging?: boolean;
  compact?: boolean;
  displayTech?: "amoled";
  sort?: "newest" | "price_asc" | "price_desc";
};

export function parseNaturalLanguageQuery(raw: string, knownBrands: string[]): ParsedNaturalQuery {
  const text = raw.trim();
  if (!text) return {};
  const result: ParsedNaturalQuery = {};
  let remainder = text;

  // Budget: "under 20000", "below ₹30,000", "under 25k"
  const underMatch = remainder.match(/\b(?:under|below|less than|max)\s*(?:₹|rs\.?|inr)?\s*(\d[\d,]*)\s*(k)?\b/i);
  if (underMatch) {
    let val = Number(underMatch[1]!.replace(/,/g, ""));
    if (underMatch[2]) val *= 1000;
    if (Number.isFinite(val) && val > 0) result.priceMax = val;
    remainder = remainder.replace(underMatch[0], " ");
  }

  // Battery: "6000mah", "5000 mAh battery"
  const batMatch = remainder.match(/\b(\d{4,5})\s*mah\b/i);
  if (batMatch) {
    result.batteryMin = Number(batMatch[1]);
    remainder = remainder.replace(batMatch[0], " ");
  }

  // RAM: "8gb ram", "12gb+"
  const ramMatch = remainder.match(/\b(\d{1,2})\s*gb\s*(?:ram|\+)?\b/i);
  if (ramMatch) {
    result.ramMin = Number(ramMatch[1]);
    remainder = remainder.replace(ramMatch[0], " ");
  }

  // Refresh rate: "120hz"
  const hzMatch = remainder.match(/\b(90|120|144)\s*hz\b/i);
  if (hzMatch) {
    result.refreshRateMin = Number(hzMatch[1]);
    remainder = remainder.replace(hzMatch[0], " ");
  }

  if (/\b5g\b/i.test(remainder)) {
    result.network5g = true;
    remainder = remainder.replace(/\b5g\b/gi, " ");
  }
  if (/\b(?:iphone|iphones|ios)\b/i.test(remainder)) {
    result.os = "ios";
    if (/\biphone/i.test(remainder)) result.brand = "Apple";
    remainder = remainder.replace(/\b(?:iphones?|ios)\b/gi, " ");
  } else if (/\bandroid\b/i.test(remainder)) {
    result.os = "android";
    remainder = remainder.replace(/\bandroid\b/gi, " ");
  }
  if (/\bwireless\s+charging\b/i.test(remainder)) {
    result.wirelessCharging = true;
    remainder = remainder.replace(/\bwireless\s+charging\b/gi, " ");
  }
  if (/\bcompact\b/i.test(remainder)) {
    result.compact = true;
    remainder = remainder.replace(/\bcompact\b/gi, " ");
  }
  if (/\bamoled\b/i.test(remainder)) {
    result.displayTech = "amoled";
    remainder = remainder.replace(/\bamoled\b/gi, " ");
  }

  for (const b of knownBrands) {
    const re = new RegExp(`\\b${b.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
    if (re.test(remainder)) {
      result.brand = b;
      remainder = remainder.replace(re, " ");
      break;
    }
  }

  // Strip filler words
  const cleaned = remainder
    .replace(/\b(?:best|good|top|phones?|smartphones?|with|for|and|in|india|display|battery|gaming|camera|usb-c)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned) result.q = cleaned;
  // Preserve "usb-c" if user asked for iPhones with USB-C
  if (/\busb-?c\b/i.test(text)) {
    result.q = result.q ? `${result.q} USB Type-C` : "USB Type-C";
  }

  return result;
}
