export type PricePositionVerdict =
  | "good_time_to_buy"
  | "near_average"
  | "historically_high"
  | "insufficient_history";

export type PricePositionResult = {
  verdict: PricePositionVerdict;
  explanation: string;
  lowest: number | null;
  highest: number | null;
  average: number | null;
  current: number | null;
};

export interface VerifiedRetailerOffer {
  phoneSlug: string;
  variantKey: string;
  retailer: string;
  productUrl: string;
  sellerName?: string;
  priceInr: number;
  availability: "in_stock" | "out_of_stock" | "preorder" | "unknown";
  verifiedAt: string;
  sourceType: "approved_api" | "affiliate_feed";
}

export interface RetailerOfferProvider {
  readonly retailer: string;
  isConfigured(): boolean;
  fetchOffers(phoneSlug: string, query: string): Promise<VerifiedRetailerOffer[]>;
}

export function evaluatePricePosition(
  currentPriceInr: number | null,
  historyPrices: number[],
): PricePositionResult {
  if (!currentPriceInr || historyPrices.length < 3) {
    return {
      verdict: "insufficient_history",
      explanation: "Not enough verified historical price observations yet to evaluate whether this is a good time to buy.",
      lowest: historyPrices.length ? Math.min(...historyPrices) : null,
      highest: historyPrices.length ? Math.max(...historyPrices) : null,
      average: historyPrices.length
        ? Math.round(historyPrices.reduce((a, b) => a + b, 0) / historyPrices.length)
        : null,
      current: currentPriceInr,
    };
  }

  const lowest = Math.min(...historyPrices);
  const highest = Math.max(...historyPrices);
  const average = Math.round(historyPrices.reduce((a, b) => a + b, 0) / historyPrices.length);

  if (currentPriceInr <= Math.round(lowest * 1.03)) {
    return {
      verdict: "good_time_to_buy",
      explanation: `Current verified price is within 3% of the lowest recorded price (₹${lowest.toLocaleString("en-IN")}).`,
      lowest,
      highest,
      average,
      current: currentPriceInr,
    };
  }

  if (currentPriceInr >= Math.round(average * 1.08)) {
    return {
      verdict: "historically_high",
      explanation: `Current verified price is at least 8% above the recorded average (₹${average.toLocaleString("en-IN")}). Waiting or setting a price alert may save money.`,
      lowest,
      highest,
      average,
      current: currentPriceInr,
    };
  }

  return {
    verdict: "near_average",
    explanation: `Current verified price is close to the recorded average (₹${average.toLocaleString("en-IN")}).`,
    lowest,
    highest,
    average,
    current: currentPriceInr,
  };
}

export function evaluatePurchaseTiming({
  currentPrice,
  historicalPrices,
  observedDays,
  currentOfferFresh,
}: {
  currentPrice: number | null;
  historicalPrices: number[];
  observedDays: number;
  currentOfferFresh: boolean;
}) {
  const valid = historicalPrices
    .filter((value) => Number.isFinite(value) && value > 0)
    .sort((a, b) => a - b);

  if (!currentOfferFresh || currentPrice === null || currentPrice <= 0 || valid.length < 10 || observedDays < 30) {
    return {
      verdict: "insufficient_data" as const,
      explanation:
        "At least 10 comparable price observations over 30+ days and a fresh verified retailer offer are required before evaluating purchase timing.",
      lowest: valid[0] ?? null,
      median: null,
    };
  }

  const lowest = valid[0]!;
  const middle = Math.floor(valid.length / 2);
  const median = valid.length % 2 === 0 ? (valid[middle - 1]! + valid[middle]!) / 2 : valid[middle]!;

  if (currentPrice <= lowest * 1.03) {
    return {
      verdict: "near_historical_low" as const,
      explanation: `Current verified offer is within 3% of the lowest comparable observed price (₹${lowest.toLocaleString("en-IN")}).`,
      lowest,
      median,
    };
  }
  if (currentPrice > median * 1.1) {
    return {
      verdict: "above_historical_median" as const,
      explanation: `Current verified offer is more than 10% above the historical median (₹${Math.round(median).toLocaleString("en-IN")}).`,
      lowest,
      median,
    };
  }
  return {
    verdict: "within_historical_range" as const,
    explanation: `Current verified offer is within the typical historical range (median ₹${Math.round(median).toLocaleString("en-IN")}).`,
    lowest,
    median,
  };
}
