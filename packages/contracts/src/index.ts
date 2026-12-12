export type PhoneSpecs = Record<string, string>;

export type Phone = {
  slug: string;
  sourcePhoneId: string;
  brand: string;
  model: string;
  releaseYear: number;
  category: string;
  summary: string;
  specs: PhoneSpecs;
  color: string;
  manufacturerUrl: string | null;
  launchDate: string | null;
  launchDateEvidence: string | null;
  modelScope: string | null;
  priceInr: number | null;
  priceBasis: string;
  priceInformation: string;
  marketAvailabilityStatus: string;
  sourceName: string;
  sourceUrl: string;
  photoUrl: string | null;
  rearPhotoUrl: string | null;
  checkedAsOf: string | null;
};

export type Accessory = {
  slug: string;
  name: string;
  category: "Case" | "Screen protection" | "Charger" | "Audio";
  description: string;
};

export type DetailedSpecification = {
  label: string;
  value: string;
  sourceUrl: string;
};

export type PhoneDetail = Phone & {
  accessories: Accessory[];
  attributes: Record<string, string>;
  detailedSpecifications: DetailedSpecification[];
};

export type RetailerLink = {
  retailer: "Amazon India" | "Flipkart";
  label: string;
  url: string;
};

export type PhoneSortOption = "newest" | "oldest" | "price_asc" | "price_desc" | "name_asc";

export type PhoneListResponse = {
  items: Phone[];
  page: number;
  pageSize: number;
  total: number;
};

export type PhoneCompareResponse = {
  items: PhoneDetail[];
};

export type CatalogCoverageRecord = {
  ordinal: number;
  recordType: "summary" | "year" | "note" | "source";
  subject: string;
  detail: string | null;
  year: number | null;
  includedModels: number | null;
  catalogueSource: string | null;
  sourceModels: number | null;
};

export type LaunchReviewCandidate = {
  model: string;
  catalogueYear: number;
  launchDateText: string;
  reason: string;
  sourceUrl: string;
  reviewStatus: string;
};

export type LaunchReviewResponse = {
  items: LaunchReviewCandidate[];
  page: number;
  pageSize: number;
  total: number;
};

export type CatalogStatistics = {
  totalPhones: number;
  totalBrands: number;
  earliestYear: number | null;
  latestYear: number | null;
  specificationCount: number;
  verifiedRecords: number;
  latestCatalogueUpdate: string | null;
};
