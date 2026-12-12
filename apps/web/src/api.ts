import type {
  Accessory,
  AccessoryCompatibilityItem,
  CatalogCoverageRecord,
  CatalogStatistics,
  LaunchReviewResponse,
  Phone,
  PhoneCompareResponse,
  PhoneDetail,
  PhoneListResponse,
  PhoneReview,
  PhoneSortOption,
  PriceHistoryPoint,
  RecommendationItem,
  RetailerLink,
  RetailerOffer,
  UpgradeAdvisorResponse,
} from "@mobiquenza/contracts";

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      ...(init?.body !== undefined ? { "content-type": "application/json" } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string; message?: string };
    throw new ApiError(body.error ?? body.message ?? `Request failed (${response.status})`, response.status);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export type PhoneQueryParams = {
  q?: string;
  brand?: string;
  brands?: string[];
  yearFrom?: number;
  yearTo?: number;
  dateFrom?: string;
  dateTo?: string;
  priceMin?: number;
  priceMax?: number;
  ramMin?: number;
  storageMin?: number;
  batteryMin?: number;
  refreshRateMin?: number;
  wiredChargingMin?: number;
  network5g?: boolean;
  os?: "android" | "ios";
  nfc?: boolean;
  esim?: boolean;
  headphoneJack?: boolean;
  wirelessCharging?: boolean;
  compact?: boolean;
  displayTech?: "amoled";
  hasPhoto?: boolean;
  hasRearPhoto?: boolean;
  sort?: PhoneSortOption;
  page?: number;
  pageSize?: number;
};

export function getPhones(params: PhoneQueryParams, signal?: AbortSignal): Promise<PhoneListResponse> {
  const query = new URLSearchParams();
  if (params.q) query.set("q", params.q);
  if (params.brand) query.set("brand", params.brand);
  if (params.brands && params.brands.length > 0) query.set("brands", params.brands.join(","));
  if (params.yearFrom) query.set("yearFrom", String(params.yearFrom));
  if (params.yearTo) query.set("yearTo", String(params.yearTo));
  if (params.dateFrom) query.set("dateFrom", params.dateFrom);
  if (params.dateTo) query.set("dateTo", params.dateTo);
  if (params.priceMin !== undefined) query.set("priceMin", String(params.priceMin));
  if (params.priceMax !== undefined) query.set("priceMax", String(params.priceMax));
  if (params.ramMin !== undefined) query.set("ramMin", String(params.ramMin));
  if (params.storageMin !== undefined) query.set("storageMin", String(params.storageMin));
  if (params.batteryMin !== undefined) query.set("batteryMin", String(params.batteryMin));
  if (params.refreshRateMin !== undefined) query.set("refreshRateMin", String(params.refreshRateMin));
  if (params.wiredChargingMin !== undefined) query.set("wiredChargingMin", String(params.wiredChargingMin));
  if (params.network5g) query.set("network5g", "true");
  if (params.os) query.set("os", params.os);
  if (params.nfc) query.set("nfc", "true");
  if (params.esim) query.set("esim", "true");
  if (params.headphoneJack) query.set("headphoneJack", "true");
  if (params.wirelessCharging) query.set("wirelessCharging", "true");
  if (params.compact) query.set("compact", "true");
  if (params.displayTech) query.set("displayTech", params.displayTech);
  if (params.hasPhoto) query.set("hasPhoto", "true");
  if (params.hasRearPhoto) query.set("hasRearPhoto", "true");
  if (params.sort) query.set("sort", params.sort);
  if (params.page) query.set("page", String(params.page));
  if (params.pageSize) query.set("pageSize", String(params.pageSize));
  return request(`/api/catalog/phones?${query.toString()}`, { signal });
}

export function getBrands(): Promise<{ items: string[] }> {
  return request("/api/catalog/brands");
}

export function getStatistics(): Promise<CatalogStatistics> {
  return request("/api/catalog/statistics");
}

export function getCatalogInfo(): Promise<{ items: CatalogCoverageRecord[] }> {
  return request("/api/catalog/catalog-info");
}

export function getLaunchReview(page: number, pageSize: number): Promise<LaunchReviewResponse> {
  return request(`/api/catalog/launch-review?page=${page}&pageSize=${pageSize}`);
}

export function getPhone(slug: string): Promise<PhoneDetail> {
  return request(`/api/catalog/phones/${encodeURIComponent(slug)}`);
}

export function getSimilarPhones(slug: string): Promise<{ items: Phone[] }> {
  return request(`/api/catalog/phones/${encodeURIComponent(slug)}/similar`);
}

export function comparePhones(slugs: string[]): Promise<PhoneCompareResponse> {
  return request(`/api/catalog/compare?slugs=${encodeURIComponent(slugs.join(","))}`);
}

export function suggestSearch(q: string, signal?: AbortSignal): Promise<{
  suggestions: Array<{
    slug: string;
    brand: string;
    model: string;
    releaseYear: number;
    priceInr: number | null;
    priceInformation: string;
    photoUrl: string | null;
  }>;
  popular: Array<{ query: string; searchCount: number }>;
  parsed: Record<string, unknown>;
}> {
  return request(`/api/catalog/search/suggest?q=${encodeURIComponent(q)}`, { signal });
}

export function getRecommendations(params: {
  budgetMax?: number;
  os?: string;
  usage?: string;
  brand?: string;
  compact?: boolean;
  limit?: number;
}): Promise<{ items: RecommendationItem[]; usage: string }> {
  const q = new URLSearchParams();
  if (params.budgetMax) q.set("budgetMax", String(params.budgetMax));
  if (params.os) q.set("os", params.os);
  if (params.usage) q.set("usage", params.usage);
  if (params.brand) q.set("brand", params.brand);
  if (params.compact) q.set("compact", "true");
  if (params.limit) q.set("limit", String(params.limit));
  return request(`/api/catalog/recommendations?${q.toString()}`);
}

export function getUpgradeAnalysis(currentSlug: string, targetSlug: string): Promise<UpgradeAdvisorResponse> {
  return request(`/api/catalog/upgrade-advisor?currentSlug=${encodeURIComponent(currentSlug)}&targetSlug=${encodeURIComponent(targetSlug)}`);
}

export function getAccessories(): Promise<{ items: Accessory[] }> {
  return request("/api/catalog/accessories");
}

export function getAccessoryCompatibility(phoneSlug?: string): Promise<{ items: AccessoryCompatibilityItem[] }> {
  const q = phoneSlug ? `?phoneSlug=${encodeURIComponent(phoneSlug)}` : "";
  return request(`/api/catalog/accessories/compatibility${q}`);
}

export function getPhoneReviews(slug: string): Promise<{ items: PhoneReview[] }> {
  return request(`/api/catalog/phones/${encodeURIComponent(slug)}/reviews`);
}

export function submitPhoneReview(
  slug: string,
  body: {
    authorLabel?: string;
    ownershipDuration?: string;
    overall: number;
    camera: number;
    battery: number;
    performance: number;
    display: number;
    software: number;
    value: number;
    title: string;
    body: string;
  },
): Promise<{ id: number; createdAt: string }> {
  return request(`/api/catalog/phones/${encodeURIComponent(slug)}/reviews`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function submitCorrectionReport(
  slug: string,
  body: { fieldName: string; reportedIssue: string; suggestedValue?: string; sourceUrl?: string },
): Promise<{ id: number; status: string }> {
  return request(`/api/catalog/phones/${encodeURIComponent(slug)}/reports`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function askMobiAi(question: string): Promise<{
  answer: string;
  parsedFilters: Record<string, unknown>;
  phones: Array<{
    slug: string;
    brand: string;
    model: string;
    releaseYear: number;
    priceInr: number | null;
    priceInformation: string;
    summary: string;
    sourceName: string;
    sourceUrl: string;
    photoUrl: string | null;
  }>;
  grounded: boolean;
  externalAiConfigured: boolean;
}> {
  return request("/api/catalog/ai/ask", {
    method: "POST",
    body: JSON.stringify({ question }),
  });
}

export function getAdminOverview(adminKey?: string): Promise<{
  dataQuality: {
    totalPhones: number;
    missingPriceInr: number;
    missingPhoto: number;
    unknown5g: number;
    missingManufacturerUrl: number;
  };
  recentReports: Array<{
    id: number;
    phoneSlug: string;
    fieldName: string;
    reportedIssue: string;
    status: string;
    createdAt: string;
  }>;
  topSearches: Array<{ query: string; searchCount: number }>;
}> {
  return request("/api/catalog/admin/overview", {
    headers: adminKey ? { "x-admin-key": adminKey } : {},
  });
}

export async function getRetailerLinks(query: string): Promise<RetailerLink[]> {
  const result = await request<{ links: RetailerLink[] }>(`/api/offers?q=${encodeURIComponent(query)}`);
  return result.links;
}

export function getPhoneOffers(slug: string): Promise<{ items: RetailerOffer[] }> {
  return request(`/api/offers/phone/${encodeURIComponent(slug)}`);
}

export function getPriceHistory(slug: string, days = 90): Promise<{
  items: PriceHistoryPoint[];
  summary: { lowest: number; highest: number; average: number; latest: number } | null;
}> {
  return request(`/api/offers/price-history/${encodeURIComponent(slug)}?days=${days}`);
}

export function getOfferAnalytics(): Promise<{ items: Array<{ retailer: string; clicks: number }> }> {
  return request("/api/offers/analytics");
}

export type Account = { id: string; email: string };
export type Session = { token: string; user: Account };

export function authenticate(email: string, password: string, mode: "login" | "register"): Promise<Session> {
  return request(`/api/auth/${mode}`, {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export function logoutAccount(token: string): Promise<void> {
  return request("/api/auth/logout", {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
  });
}

export function exportAccountData(token: string): Promise<unknown> {
  return request("/api/auth/export", { headers: { authorization: `Bearer ${token}` } });
}

export function deleteAccount(token: string): Promise<void> {
  return request("/api/auth/account", {
    method: "DELETE",
    headers: { authorization: `Bearer ${token}` },
  });
}

export function getFavorites(token: string): Promise<{ items: string[] }> {
  return request("/api/auth/favorites", { headers: { authorization: `Bearer ${token}` } });
}

export function updateFavorite(token: string, slug: string, save: boolean): Promise<void> {
  return request(`/api/auth/favorites/${encodeURIComponent(slug)}`, {
    method: save ? "POST" : "DELETE",
    headers: { authorization: `Bearer ${token}` },
  });
}

export function getSavedComparisons(token: string): Promise<{ items: Array<{ id: string; title: string; slugs: string[]; createdAt: string }> }> {
  return request("/api/auth/comparisons", { headers: { authorization: `Bearer ${token}` } });
}

export function saveComparison(token: string, title: string, slugs: string[]): Promise<{ id: string; title: string; slugs: string[] }> {
  return request("/api/auth/comparisons", {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify({ title, slugs }),
  });
}

export function getPriceAlerts(token: string): Promise<{ items: Array<{ id: string; phoneSlug: string; targetPriceInr: number; active: boolean; createdAt: string }> }> {
  return request("/api/auth/alerts", { headers: { authorization: `Bearer ${token}` } });
}

export function createPriceAlert(token: string, phoneSlug: string, targetPriceInr: number): Promise<{ id: string }> {
  return request("/api/auth/alerts", {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify({ phoneSlug, targetPriceInr }),
  });
}

export function deletePriceAlert(token: string, id: string): Promise<void> {
  return request(`/api/auth/alerts/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: { authorization: `Bearer ${token}` },
  });
}

export type { Accessory, Phone };
