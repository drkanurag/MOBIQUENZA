import type {
  Accessory,
  AccessoryCompatibilityItem,
  CatalogCoverageRecord,
  CatalogStatistics,
  LaunchReviewResponse,
  NewsArticle,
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
    credentials: "same-origin",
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
  reverseCharging?: boolean;
  expandableStorage?: boolean;
  ois?: boolean;
  withoutNfc?: boolean;
  withoutEsim?: boolean;
  withoutHeadphoneJack?: boolean;
  withoutWirelessCharging?: boolean;
  withoutCurvedDisplay?: boolean;
  includeArchived?: boolean;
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
  if (params.reverseCharging) query.set("reverseCharging", "true");
  if (params.expandableStorage) query.set("expandableStorage", "true");
  if (params.ois) query.set("ois", "true");
  if (params.withoutNfc) query.set("withoutNfc", "true");
  if (params.withoutEsim) query.set("withoutEsim", "true");
  if (params.withoutHeadphoneJack) query.set("withoutHeadphoneJack", "true");
  if (params.withoutWirelessCharging) query.set("withoutWirelessCharging", "true");
  if (params.withoutCurvedDisplay) query.set("withoutCurvedDisplay", "true");
  if (params.includeArchived) query.set("includeArchived", "true");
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

export function getPhone(slug: string, signal?: AbortSignal): Promise<PhoneDetail> {
  return request(`/api/catalog/phones/${encodeURIComponent(slug)}`, { signal });
}

export function getSimilarPhones(slug: string, signal?: AbortSignal): Promise<{ items: Phone[] }> {
  return request(`/api/catalog/phones/${encodeURIComponent(slug)}/similar`, { signal });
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

export function getPhoneReviews(slug: string, signal?: AbortSignal): Promise<{ items: PhoneReview[] }> {
  return request(`/api/catalog/phones/${encodeURIComponent(slug)}/reviews`, { signal });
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
    verifiedPhones?: number;
  };
  recentReports: Array<{
    id: number;
    phoneSlug: string;
    fieldName: string;
    reportedIssue: string;
    suggestedValue?: string | null;
    status: string;
    createdAt: string;
  }>;
  pendingReviews?: Array<{
    id: number;
    phoneSlug: string;
    authorLabel: string;
    title: string;
    body: string;
    overall: number;
    status: string;
    createdAt: string;
  }>;
  topSearches: Array<{ query: string; searchCount: number }>;
  auditLogs?: Array<{
    id: number;
    actorEmail: string;
    actorRole: string;
    action: string;
    targetType: string;
    targetId: string;
    createdAt: string;
  }>;
}> {
  return request("/api/catalog/admin/overview", {
    headers: adminKey ? { "x-admin-key": adminKey } : {},
  });
}

export function updateReportStatus(
  id: number,
  status: "open" | "resolved" | "dismissed",
  adminKey?: string,
): Promise<{ id: number; status: string }> {
  return request(`/api/catalog/admin/reports/${id}`, {
    method: "PATCH",
    headers: adminKey ? { "x-admin-key": adminKey } : {},
    body: JSON.stringify({ status }),
  });
}

export function updateReviewStatus(
  id: number,
  status: "published" | "pending" | "rejected",
  adminKey?: string,
): Promise<{ id: number; status: string }> {
  return request(`/api/catalog/admin/reviews/${id}`, {
    method: "PATCH",
    headers: adminKey ? { "x-admin-key": adminKey } : {},
    body: JSON.stringify({ status }),
  });
}

export async function getRetailerLinks(query: string): Promise<RetailerLink[]> {
  const result = await request<{ links: RetailerLink[] }>(`/api/offers?q=${encodeURIComponent(query)}`);
  return result.links;
}

export function getPhoneOffers(slug: string, signal?: AbortSignal): Promise<{ items: RetailerOffer[] }> {
  return request(`/api/offers/phone/${encodeURIComponent(slug)}`, { signal });
}

export function getPriceHistory(
  slug: string,
  days = 90,
  variantKey?: string,
  signal?: AbortSignal,
): Promise<{
  items: PriceHistoryPoint[];
  summary: { lowest: number; highest: number; average: number; latest: number } | null;
}> {
  const params = new URLSearchParams({ days: String(days) });
  if (variantKey) params.set("variantKey", variantKey);
  return request(`/api/offers/price-history/${encodeURIComponent(slug)}?${params}`, { signal });
}

export function getPricePosition(slug: string, currentPriceInr?: number | null, signal?: AbortSignal): Promise<{
  verdict: "good_time_to_buy" | "near_average" | "historically_high" | "insufficient_history";
  explanation: string;
  lowest: number | null;
  highest: number | null;
  average: number | null;
  current: number | null;
}> {
  const q = currentPriceInr ? `?currentPriceInr=${currentPriceInr}` : "";
  return request(`/api/offers/price-position/${encodeURIComponent(slug)}${q}`, { signal });
}

export function getOfferAnalytics(): Promise<{ items: Array<{ retailer: string; clicks: number }> }> {
  return request("/api/offers/analytics");
}

export type Account = {
  id: string;
  email: string;
  role: "customer" | "editor" | "moderator" | "administrator";
  emailVerified?: boolean;
};
export type Session = { user: Account };

export function getSession(): Promise<Session> {
  return request("/api/auth/me");
}

export function authenticate(email: string, password: string, mode: "login" | "register"): Promise<Session> {
  return request(`/api/auth/${mode}`, {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export function logoutAccount(): Promise<void> {
  return request("/api/auth/logout", { method: "POST" });
}

export function logoutAllDevices(): Promise<void> {
  return request("/api/auth/logout-all", { method: "POST" });
}

export function exportAccountData(): Promise<unknown> {
  return request("/api/auth/export");
}

export function deleteAccount(): Promise<void> {
  return request("/api/auth/account", { method: "DELETE" });
}

export function getFavorites(): Promise<{ items: string[] }> {
  return request("/api/auth/favorites");
}

export function updateFavorite(slug: string, save: boolean): Promise<void> {
  return request(`/api/auth/favorites/${encodeURIComponent(slug)}`, {
    method: save ? "POST" : "DELETE",
  });
}

export function getSavedComparisons(): Promise<{ items: Array<{ id: string; title: string; slugs: string[]; createdAt: string }> }> {
  return request("/api/auth/comparisons");
}

export function saveComparison(title: string, slugs: string[]): Promise<{ id: string; title: string; slugs: string[] }> {
  return request("/api/auth/comparisons", {
    method: "POST",
    body: JSON.stringify({ title, slugs }),
  });
}

export function getPriceAlerts(): Promise<{ items: Array<{ id: string; phoneSlug: string; targetPriceInr: number; active: boolean; createdAt: string }> }> {
  return request("/api/auth/alerts");
}

export function createPriceAlert(phoneSlug: string, targetPriceInr: number): Promise<{ id: string }> {
  return request("/api/auth/alerts", {
    method: "POST",
    body: JSON.stringify({ phoneSlug, targetPriceInr }),
  });
}

export function deletePriceAlert(id: string): Promise<void> {
  return request(`/api/auth/alerts/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function getUserPreferences(): Promise<{
  preferredBrands: string[];
  preferredBudgetInr: number | null;
  currentPhoneSlug: string | null;
  emailAlertsEnabled: boolean;
}> {
  return request("/api/auth/preferences");
}

export function updateUserPreferences(prefs: {
  preferredBrands: string[];
  preferredBudgetInr: number | null;
  currentPhoneSlug: string | null;
  emailAlertsEnabled: boolean;
}): Promise<typeof prefs> {
  return request("/api/auth/preferences", {
    method: "PUT",
    body: JSON.stringify(prefs),
  });
}

export function getPhoneSoftwareSupport(slug: string, signal?: AbortSignal): Promise<{
  phoneSlug: string;
  launchOs: string | null;
  promisedOsUpgrades: number | null;
  securitySupportUntil: string | null;
  latestDocumentedOs: string | null;
  latestDocumentedPatch: string | null;
  sourceUrl: string | null;
  verifiedAt: string | null;
  notes: string | null;
}> {
  return request(`/api/catalog/phones/${encodeURIComponent(slug)}/software`, { signal });
}

export function getNewsArticles(params: {
  category?: string;
  q?: string;
  phoneSlug?: string;
  cursorPublishedAt?: string;
  cursorId?: string;
  page?: number;
  pageSize?: number;
} = {}): Promise<{
  items: NewsArticle[];
  page: number;
  pageSize: number;
  total: number;
  nextCursor?: { publishedAt: string; id: string } | null;
}> {
  const q = new URLSearchParams();
  if (params.category) q.set("category", params.category);
  if (params.q) q.set("q", params.q);
  if (params.phoneSlug) q.set("phoneSlug", params.phoneSlug);
  if (params.cursorPublishedAt) q.set("cursorPublishedAt", params.cursorPublishedAt);
  if (params.cursorId) q.set("cursorId", params.cursorId);
  if (params.page) q.set("page", String(params.page));
  if (params.pageSize) q.set("pageSize", String(params.pageSize));
  return request(`/api/news/articles?${q.toString()}`);
}

export function getNewsCategories(): Promise<{ items: Array<{ id: string; label: string; count: number }> }> {
  return request("/api/news/categories");
}

export function getNewsSources(): Promise<{
  items: Array<{
    id: number;
    name: string;
    websiteUrl: string;
    providerType: string;
    rightsApproved: boolean;
    enabled: boolean;
    lastSuccessfulFetch: string | null;
  }>;
}> {
  return request("/api/news/sources");
}

export function getSavedNewsSlugs(): Promise<{ items: string[] }> {
  return request("/api/auth/news/saved");
}

export function toggleSavedNews(slug: string, save: boolean): Promise<void> {
  return request(`/api/auth/news/saved/${encodeURIComponent(slug)}`, {
    method: save ? "POST" : "DELETE",
  });
}

export function getAdminNewsSources(adminKey?: string): Promise<{
  items: Array<{
    id: number;
    name: string;
    website_url: string;
    feed_url: string | null;
    provider_type: string;
    rights_approved: boolean;
    enabled: boolean;
    allow_excerpt: boolean;
    allow_thumbnail: boolean;
    article_count: number;
    consecutive_failures: number;
    last_error: string | null;
  }>;
}> {
  return request("/api/news/admin/sources", {
    headers: adminKey ? { "x-admin-key": adminKey } : {},
  });
}

export function updateAdminNewsSource(
  id: number,
  patch: { rightsApproved?: boolean; enabled?: boolean; allowExcerpt?: boolean; allowThumbnail?: boolean },
  adminKey?: string,
): Promise<unknown> {
  return request(`/api/news/admin/sources/${id}`, {
    method: "PATCH",
    headers: adminKey ? { "x-admin-key": adminKey } : {},
    body: JSON.stringify(patch),
  });
}

export function triggerNewsRefresh(adminKey?: string): Promise<{ jobId: string; status: string }> {
  return request("/api/news/admin/refresh", {
    method: "POST",
    headers: adminKey ? { "x-admin-key": adminKey } : {},
  });
}

export type { Accessory, Phone };
