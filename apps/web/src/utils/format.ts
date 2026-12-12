import type { Phone, PriceType, ProductLifecycle, RetailAvailability } from "@mobiquenza/contracts";

export function formatPriceInr(value: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value);
}

export function priceTypeLabel(priceType: PriceType, priceInr: number | null): string {
  if (priceInr === null) return "Price undisclosed";
  switch (priceType) {
    case "official_launch":
      return "Official launch price";
    case "current_retailer":
      return "Verified retailer price";
    case "manufacturer_retail":
      return "Manufacturer MRP";
    case "discounted":
      return "Verified discounted price";
    case "refurbished":
      return "Refurbished price";
    case "historical_catalogue":
      return "Historical catalogue price";
    default:
      return "Source-listed price";
  }
}

export function lifecycleLabel(status: ProductLifecycle): string {
  switch (status) {
    case "launched":
      return "Released";
    case "upcoming":
      return "Upcoming";
    case "announced":
      return "Announced";
    case "discontinued":
      return "Discontinued";
    case "rumored":
      return "Rumored";
    default:
      return "Status unknown";
  }
}

export function retailAvailabilityLabel(status: RetailAvailability): string {
  switch (status) {
    case "in_stock":
      return "In stock";
    case "out_of_stock":
      return "Out of stock";
    case "preorder":
      return "Pre-order";
    default:
      return "Retail stock unverified";
  }
}

export function formatRevealDate(launchDate: string | null, releaseYear: number): string {
  if (!launchDate) return String(releaseYear);
  const parsed = new Date(`${launchDate}T00:00:00Z`);
  if (Number.isNaN(parsed.valueOf())) return String(releaseYear);
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

export function formatSpecLabel(value: string): string {
  return value
    .replace(/[_-]+/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/^./, (letter) => letter.toUpperCase());
}

export function phoneDisplayPrice(phone: Pick<Phone, "priceInr" | "priceInformation">): string {
  if (phone.priceInr !== null) return formatPriceInr(phone.priceInr);
  return phone.priceInformation || "Price undisclosed";
}

export type Lang = "en" | "hi";

const translations: Record<Lang, Record<string, string>> = {
  en: {
    smartphones: "Smartphones",
    compare: "Compare",
    findMyPhone: "Find My Phone",
    upgradeAdvisor: "Upgrade Advisor",
    accessories: "Accessories",
    launches: "Launches",
    guides: "Guides",
    searchPlaceholder: "Search phones, specs, or ask e.g. 'Samsung under 20000'…",
    heroTitle: "Your next phone. Your smartest decision.",
    heroSubtitle:
      "Discover Indian smartphones, compare verified specifications, track historical prices, and find compatible accessories.",
    findPerfectCta: "Find My Perfect Phone",
    browseCatalogCta: "Browse Smartphones",
    pulse: "Pulse",
    account: "Account",
    myPhone: "My Smartphone",
    softwareSupport: "Software Support",
    filters: "Filters",
    clearFilters: "Clear all",
    differencesOnly: "Differences only",
    loadMore: "Load more",
    signIn: "Sign in",
    signOut: "Sign out",
    save: "Save",
    loading: "Loading…",
    errorGeneric: "Something went wrong. Please try again.",
  },
  hi: {
    smartphones: "स्मार्टफ़ोन",
    compare: "तुलना करें",
    findMyPhone: "सही फ़ोन चुनें",
    upgradeAdvisor: "अपग्रेड सलाहकार",
    accessories: "एक्सेसरीज़",
    launches: "नए लॉन्च",
    guides: "गाइड्स",
    searchPlaceholder: "फ़ोन या स्पेक्स खोजें, जैसे 'Samsung under 20000'…",
    heroTitle: "आपका अगला फ़ोन। सबसे समझदार फ़ैसला।",
    heroSubtitle:
      "भारतीय स्मार्टफ़ोन खोजें, सत्यापित स्पेसिफ़िकेशन की तुलना करें, क़ीमतें देखें और सही एक्सेसरीज़ चुनें।",
    findPerfectCta: "मेरा सही फ़ोन खोजें",
    browseCatalogCta: "सभी स्मार्टफ़ोन देखें",
    pulse: "टेक न्यूज़",
    account: "मेरा खाता",
    myPhone: "मेरा स्मार्टफ़ोन",
    softwareSupport: "सॉफ़्टवेयर सपोर्ट",
    filters: "फ़िल्टर",
    clearFilters: "सभी हटाएँ",
    differencesOnly: "केवल अंतर दिखाएँ",
    loadMore: "और लोड करें",
    signIn: "साइन इन करें",
    signOut: "साइन आउट",
    save: "सेव करें",
    loading: "लोड हो रहा है…",
    errorGeneric: "कुछ गड़बड़ हो गई। कृपया पुनः प्रयास करें।",
  },
};

export function t(lang: Lang, key: string): string {
  return translations[lang][key] ?? translations.en[key] ?? key;
}
