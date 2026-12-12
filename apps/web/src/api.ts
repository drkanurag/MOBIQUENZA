import type {
  Accessory,
  CatalogCoverageRecord,
  CatalogStatistics,
  LaunchReviewResponse,
  Phone,
  PhoneCompareResponse,
  PhoneDetail,
  PhoneListResponse,
  PhoneSortOption,
  RetailerLink,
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
  network5g?: boolean;
  os?: "android" | "ios";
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
  if (params.network5g) query.set("network5g", "true");
  if (params.os) query.set("os", params.os);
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

export function getCatalogInfo(): Promise<{ items: CatalogCoverageRecord[] }> {
  return request("/api/catalog/catalog-info");
}

export function getCatalogStatistics(): Promise<CatalogStatistics> {
  return request("/api/catalog/statistics");
}

export function getLaunchReview(page: number, pageSize: number): Promise<LaunchReviewResponse> {
  return request(`/api/catalog/launch-review?page=${page}&pageSize=${pageSize}`);
}

export function getPhone(slug: string, signal?: AbortSignal): Promise<PhoneDetail> {
  return request(`/api/catalog/phones/${encodeURIComponent(slug)}`, { signal });
}

export function comparePhones(slugs: string[]): Promise<PhoneCompareResponse> {
  return request(`/api/catalog/compare?slugs=${encodeURIComponent(slugs.join(","))}`);
}

export async function getRetailerLinks(query: string): Promise<RetailerLink[]> {
  const result = await request<{ links: RetailerLink[] }>(`/api/offers?q=${encodeURIComponent(query)}`);
  return result.links;
}

export type Account = { id: string; email: string };
export type Session = { token: string; user: Account };

export function authenticate(email: string, password: string, mode: "login" | "register"): Promise<Session> {
  return request(`/api/auth/${mode}`, {
    method: "POST",
    body: JSON.stringify({ email, password }),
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

export type { Accessory, Phone };
