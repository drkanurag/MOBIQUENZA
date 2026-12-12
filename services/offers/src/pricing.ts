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
