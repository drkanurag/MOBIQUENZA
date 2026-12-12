export type PhoneSpecs = Record<string, string>;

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

export type RetailAvailability = "in_stock" | "out_of_stock" | "preorder" | "unknown";

export type UserRole = "customer" | "editor" | "moderator" | "administrator";

export type VerificationStatus =
  | "officially_verified"
  | "independently_verified"
  | "multiple_sources"
  | "source_reported"
  | "conflicting"
  | "unverified";

export type SpecificationVerification = {
  fieldName: string;
  verificationStatus: VerificationStatus;
  evidenceUrl: string | null;
  verifiedAt: string | null;
  verificationNotes: string | null;
};

export type NormalizedSpecs = {
  network5gStatus: SupportStatus;
  nfcStatus?: SupportStatus;
  esimStatus?: SupportStatus;
  wirelessChargingStatus?: SupportStatus;
  reverseChargingStatus?: SupportStatus;
  headphoneJackStatus?: SupportStatus;
  expandableStorageStatus?: SupportStatus;
  oisStatus?: SupportStatus;
  waterResistanceStatus?: SupportStatus;
  usbConnector?: string | null;
  displayTech?: string | null;
  chargingProtocol?: string | null;
  ramMaxGb: number | null;
  storageMaxGb: number | null;
  batteryMah: number | null;
  refreshRateHz: number | null;
  displayInches: number | null;
  wiredChargingW: number | null;
  weightG: number | null;
};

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
  priceType: PriceType;
  priceBasis: string;
  priceInformation: string;
  marketAvailabilityStatus: string;
  lifecycleStatus: ProductLifecycle;
  retailAvailability: RetailAvailability;
  normalized: NormalizedSpecs;
  sourceName: string;
  sourceUrl: string;
  photoUrl: string | null;
  rearPhotoUrl: string | null;
  checkedAsOf: string | null;
};

export type CatalogStatistics = {
  totalPhones: number;
  totalBrands: number;
  earliestYear: number | null;
  latestYear: number | null;
  specificationCount: number;
  verifiedRecords: number;
  verifiedSpecificationsCount?: number;
  reviewCandidatesCount: number;
  phonesWithPhoto: number;
  phonesWithInrPrice: number;
  phones5gSupported: number;
  listed5gCount?: number;
  latestCatalogueUpdate: string | null;
  sources: Array<{ sourceName: string; count: number }>;
};

export type Accessory = {
  slug: string;
  name: string;
  category: string;
  description: string;
};

export type CompatibilityStatus =
  | "verified_compatible"
  | "manufacturer_listed"
  | "potentially_compatible"
  | "incompatible"
  | "unknown";

export type AccessoryCompatibilityItem = Accessory & {
  compatibility: CompatibilityStatus;
  notes: string;
};

export type RecommendationItem = {
  phone: Phone;
  match: number | null;
  confidence: number;
  reasons: string[];
  disadvantages: string[];
};

export type UpgradeComparisonDiff = {
  aspect: string;
  currentValue: string;
  targetValue: string;
  verdict: "upgrade" | "downgrade" | "unchanged" | "unknown";
  note: string;
};

export type UpgradeAdvisorResponse = {
  currentPhone: Phone;
  targetPhone: Phone;
  recommendation: "upgrade" | "marginal" | "keep_current";
  summary: string;
  differences: UpgradeComparisonDiff[];
};

export type PhoneReview = {
  id: number;
  phoneSlug: string;
  authorLabel: string;
  verifiedPurchase: boolean;
  ownershipDuration: string | null;
  ratings: {
    overall: number;
    camera: number;
    battery: number;
    performance: number;
    display: number;
    software: number;
    value: number;
  };
  title: string;
  body: string;
  helpfulCount: number;
  createdAt: string;
};

export type RetailerOffer = {
  id: number;
  phoneSlug: string;
  variantKey: string;
  retailer: string;
  productUrl: string;
  sellerName: string | null;
  priceInr: number | null;
  availability: string;
  verifiedAt: string | null;
};

export type PriceHistoryPoint = {
  retailer: string;
  variantKey: string;
  priceInr: number;
  recordedAt: string;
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
  verifications?: SpecificationVerification[];
  variants?: PhoneVariant[];
};

export type PhoneVariant = {
  id: number;
  phoneSlug: string;
  variantKey: string;
  region: "IN" | "GLOBAL";
  ramGb: number | null;
  storageGb: number | null;
  colorName: string | null;
  colorHex: string | null;
  modelNumber: string | null;
  priceInr: number | null;
  priceType: PriceType;
  availability: RetailAvailability;
};

export type NewsCategory =
  | "smartphone-news"
  | "india-tech"
  | "upcoming-launches"
  | "android"
  | "apple-ios"
  | "ai"
  | "processors"
  | "gadgets"
  | "wearables"
  | "accessories"
  | "cybersecurity"
  | "telecom-5g"
  | "business-industry"
  | "reviews"
  | "deals"
  | "buying-guides";

export type NewsArticle = {
  id: string;
  sourceName: string;
  sourceUrl: string;
  canonicalUrl: string;
  slug: string;
  title: string;
  excerpt: string | null;
  author: string | null;
  imageUrl: string | null;
  category: string;
  region: string | null;
  language: string;
  publishedAt: string;
  tags: string[];
  relatedPhoneSlugs: string[];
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
