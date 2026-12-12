import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, FormEvent, ReactNode } from "react";
import type {
  Accessory,
  Phone,
  PhoneDetail,
  PhoneSortOption,
  RetailerLink,
} from "@mobiquenza/contracts";
import {
  ApiError,
  authenticate,
  getBrands,
  getCatalogStatistics,
  getFavorites,
  getPhone,
  getPhones,
  getRetailerLinks,
  updateFavorite,
} from "./api.js";
import type { Session } from "./api.js";
import { CompareDialog } from "./CompareDialog.js";

type CompareMeta = Pick<Phone, "slug" | "brand" | "model" | "color" | "photoUrl" | "rearPhotoUrl" | "priceInr" | "releaseYear">;

const latestCatalogYear = Math.max(new Date().getFullYear(), 2026);
const years = [
  "All years",
  ...Array.from({ length: latestCatalogYear - 2022 + 1 }, (_value, index) => String(latestCatalogYear - index)),
];
const pageSize = 24;

const pricePresets = [
  { id: "all", label: "Any price", min: "", max: "" },
  { id: "under15", label: "Under ₹15k", min: "", max: "14999" },
  { id: "15to30", label: "₹15k – ₹30k", min: "15000", max: "29999" },
  { id: "30to50", label: "₹30k – ₹50k", min: "30000", max: "49999" },
  { id: "50plus", label: "₹50k+", min: "50000", max: "" },
] as const;

const hiddenAttributeKeys = new Set([
  "photo_url",
  "photo_source_url",
  "photo_source_type",
  "photo_reuse_rights",
  "rear_photo_url",
  "rear_photo_license",
  "rear_photo_license_url",
  "rear_photo_author",
  "rear_photo_source_page",
  "source_fields_count",
  "launch_date_evidence",
  "model_scope",
  "price_basis",
  "price_information",
  "market_availability_status",
]);

function App() {
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    try {
      const savedTheme = window.localStorage.getItem("mobiquenza-theme");
      if (savedTheme === "light" || savedTheme === "dark") return savedTheme;
    } catch {
      // Storage may be unavailable; use the system preference instead.
    }
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  });
  const [phones, setPhones] = useState<Phone[]>([]);
  const [brands, setBrands] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);

  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [brand, setBrand] = useState("All brands");
  const [year, setYear] = useState("All years");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [priceMin, setPriceMin] = useState("");
  const [priceMax, setPriceMax] = useState("");
  const [debouncedPriceMin, setDebouncedPriceMin] = useState("");
  const [debouncedPriceMax, setDebouncedPriceMax] = useState("");
  const [ramMin, setRamMin] = useState("");
  const [storageMin, setStorageMin] = useState("");
  const [batteryMin, setBatteryMin] = useState("");
  const [refreshRateMin, setRefreshRateMin] = useState("");
  const [network5g, setNetwork5g] = useState(false);
  const [os, setOs] = useState<"" | "android" | "ios">("");
  const [hasPhoto, setHasPhoto] = useState(false);
  const [hasRearPhoto, setHasRearPhoto] = useState(false);
  const [sort, setSort] = useState<PhoneSortOption>("newest");
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [selected, setSelected] = useState<PhoneDetail | null>(null);
  const detailRequest = useRef<AbortController | null>(null);
  useEffect(() => () => detailRequest.current?.abort(), []);
  const [compareItems, setCompareItems] = useState<CompareMeta[]>(() => {
    try {
      const raw = window.localStorage.getItem("mobiquenza-compare");
      const parsed = raw ? (JSON.parse(raw) as CompareMeta[]) : [];
      return Array.isArray(parsed) ? parsed.slice(0, 4) : [];
    } catch {
      return [];
    }
  });
  const [compareOpen, setCompareOpen] = useState(false);
  const [catalogStats, setCatalogStats] = useState<{
    totalPhones: number;
    totalBrands: number;
    earliestYear: number | null;
    latestYear: number | null;
  } | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [authOpen, setAuthOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem("mobiquenza-theme", theme);
    } catch {
      // The theme still applies for this visit.
    }
  }, [theme]);

  useEffect(() => {
    try {
      window.localStorage.setItem("mobiquenza-compare", JSON.stringify(compareItems));
    } catch {
      // ignore storage quota errors
    }
  }, [compareItems]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setDebouncedQuery("");
      return;
    }
    const timer = window.setTimeout(() => setDebouncedQuery(trimmed), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedPriceMin(priceMin.trim());
      setDebouncedPriceMax(priceMax.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [priceMin, priceMax]);

  const parsedPriceMin = /^\d+$/.test(debouncedPriceMin) ? Number(debouncedPriceMin) : undefined;
  const parsedPriceMax = /^\d+$/.test(debouncedPriceMax) ? Number(debouncedPriceMax) : undefined;
  const invalidPriceRange = parsedPriceMin !== undefined && parsedPriceMax !== undefined && parsedPriceMax < parsedPriceMin;
  const invalidDateRange = Boolean(dateFrom && dateTo && dateTo < dateFrom);

  useEffect(() => {
    if (invalidPriceRange) {
      setLoading(false);
      setError("Maximum price must be greater than or equal to minimum price.");
      return;
    }
    if (invalidDateRange) {
      setLoading(false);
      setError("Reveal end date must be on or after the start date.");
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError("");
    getPhones({
      q: debouncedQuery || undefined,
      brand: brand === "All brands" ? undefined : brand,
      yearFrom: year === "All years" ? 2022 : Number(year),
      yearTo: year === "All years" ? 9999 : Number(year),
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      priceMin: parsedPriceMin,
      priceMax: parsedPriceMax,
      ramMin: ramMin ? Number(ramMin) : undefined,
      storageMin: storageMin ? Number(storageMin) : undefined,
      batteryMin: batteryMin ? Number(batteryMin) : undefined,
      refreshRateMin: refreshRateMin ? Number(refreshRateMin) : undefined,
      network5g: network5g || undefined,
      os: os || undefined,
      hasPhoto: hasPhoto || undefined,
      hasRearPhoto: hasRearPhoto || undefined,
      sort,
      page,
      pageSize,
    }, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setPhones(result.items);
          setTotal(result.total);
          setError("");
        }
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load phones.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [
    debouncedQuery,
    brand,
    year,
    dateFrom,
    dateTo,
    parsedPriceMin,
    parsedPriceMax,
    invalidPriceRange,
    invalidDateRange,
    ramMin,
    storageMin,
    batteryMin,
    refreshRateMin,
    network5g,
    os,
    hasPhoto,
    hasRearPhoto,
    sort,
    page,
  ]);

  useEffect(() => {
    let active = true;
    getBrands()
      .then((brandResult) => {
        if (active) setBrands(brandResult.items);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load brands.");
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    getCatalogStatistics()
      .then((stats) => {
        if (active) {
          setCatalogStats(stats);
        }
      })
      .catch(() => {
        // The catalogue still loads; no hardcoded fallback count is shown.
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!session) {
      setFavorites([]);
      return;
    }
    let active = true;
    getFavorites(session.token)
      .then((result) => {
        if (active) setFavorites(result.items);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        if (cause instanceof ApiError && cause.status === 401) {
          setSession(null);
          return;
        }
        setError(cause instanceof Error ? cause.message : "Could not load saved phones.");
      });
    return () => {
      active = false;
    };
  }, [session]);

  const brandOptions = useMemo(() => ["All brands", ...brands], [brands]);
  const firstItem = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const lastItem = Math.min(page * pageSize, total);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const activeChips = useMemo(() => {
    const chips: Array<{ id: string; label: string; clear: () => void }> = [];
    if (query.trim()) chips.push({ id: "q", label: `Search: "${query.trim()}"`, clear: () => { setQuery(""); setDebouncedQuery(""); setPage(1); } });
    if (brand !== "All brands") chips.push({ id: "brand", label: `Brand: ${brand}`, clear: () => { setBrand("All brands"); setPage(1); } });
    if (year !== "All years") chips.push({ id: "year", label: `Year: ${year}`, clear: () => { setYear("All years"); setPage(1); } });
    if (dateFrom || dateTo) {
      chips.push({
        id: "dates",
        label: `Revealed: ${dateFrom || "2022"} → ${dateTo || "Now"}`,
        clear: () => { setDateFrom(""); setDateTo(""); setPage(1); },
      });
    }
    if (priceMin.trim() || priceMax.trim()) {
      const minLabel = priceMin.trim() ? formatPrice(Number(priceMin.trim())) : "₹0";
      const maxLabel = priceMax.trim() ? formatPrice(Number(priceMax.trim())) : "Any";
      chips.push({
        id: "price",
        label: `Price: ${minLabel} – ${maxLabel}`,
        clear: () => { setPriceMin(""); setPriceMax(""); setDebouncedPriceMin(""); setDebouncedPriceMax(""); setPage(1); },
      });
    }
    if (network5g) chips.push({ id: "5g", label: "5G Ready", clear: () => { setNetwork5g(false); setPage(1); } });
    if (hasRearPhoto) chips.push({ id: "rear", label: "Rear photos only", clear: () => { setHasRearPhoto(false); setPage(1); } });
    if (hasPhoto) chips.push({ id: "photo", label: "With photo", clear: () => { setHasPhoto(false); setPage(1); } });
    if (os) chips.push({ id: "os", label: `OS: ${os === "ios" ? "iOS" : "Android"}`, clear: () => { setOs(""); setPage(1); } });
    if (ramMin) chips.push({ id: "ram", label: `${ramMin}GB+ RAM`, clear: () => { setRamMin(""); setPage(1); } });
    if (storageMin) chips.push({ id: "storage", label: `${storageMin}GB+ Storage`, clear: () => { setStorageMin(""); setPage(1); } });
    if (refreshRateMin) chips.push({ id: "hz", label: `${refreshRateMin}Hz+ Display`, clear: () => { setRefreshRateMin(""); setPage(1); } });
    if (batteryMin) chips.push({ id: "battery", label: `${Number(batteryMin).toLocaleString()}+ mAh`, clear: () => { setBatteryMin(""); setPage(1); } });
    return chips;
  }, [query, brand, year, dateFrom, dateTo, priceMin, priceMax, network5g, hasRearPhoto, hasPhoto, os, ramMin, storageMin, refreshRateMin, batteryMin]);

  function resetFilters() {
    setQuery("");
    setDebouncedQuery("");
    setBrand("All brands");
    setYear("All years");
    setDateFrom("");
    setDateTo("");
    setPriceMin("");
    setPriceMax("");
    setDebouncedPriceMin("");
    setDebouncedPriceMax("");
    setRamMin("");
    setStorageMin("");
    setBatteryMin("");
    setRefreshRateMin("");
    setNetwork5g(false);
    setOs("");
    setHasPhoto(false);
    setHasRearPhoto(false);
    setPage(1);
  }

  function applyQuickPreset(preset: "under15" | "15to30" | "5g" | "2026") {
    resetFilters();
    if (preset === "under15") {
      setPriceMax("14999");
      setDebouncedPriceMax("14999");
    } else if (preset === "15to30") {
      setPriceMin("15000");
      setPriceMax("29999");
      setDebouncedPriceMin("15000");
      setDebouncedPriceMax("29999");
    } else if (preset === "5g") {
      setNetwork5g(true);
    } else if (preset === "2026") {
      setYear("2026");
    }
    document.getElementById("phones")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function changePage(nextPage: number) {
    setPage(nextPage);
    document.getElementById("phones")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function closePhone() {
    detailRequest.current?.abort();
    setSelected(null);
  }

  async function openPhone(phone: Phone) {
    detailRequest.current?.abort();
    const controller = new AbortController();
    detailRequest.current = controller;
    try {
      const detail = await getPhone(phone.slug, controller.signal);
      if (!controller.signal.aborted) setSelected(detail);
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(cause instanceof Error ? cause.message : "Could not load phone details.");
      }
    } finally {
      if (detailRequest.current === controller) detailRequest.current = null;
    }
  }

  function toggleCompare(phone: CompareMeta) {
    setCompareItems((current) => {
      if (current.some((item) => item.slug === phone.slug)) {
        return current.filter((item) => item.slug !== phone.slug);
      }
      if (current.length >= 4) {
        setError("You can compare up to 4 phones at once. Remove one to add another.");
        return current;
      }
      return [...current, {
        slug: phone.slug,
        brand: phone.brand,
        model: phone.model,
        color: phone.color,
        photoUrl: phone.photoUrl,
        rearPhotoUrl: phone.rearPhotoUrl,
        priceInr: phone.priceInr,
        releaseYear: phone.releaseYear,
      }];
    });
  }

  function addToCompare(phone: CompareMeta) {
    setCompareItems((current) => {
      if (current.some((item) => item.slug === phone.slug) || current.length >= 4) return current;
      return [...current, {
        slug: phone.slug,
        brand: phone.brand,
        model: phone.model,
        color: phone.color,
        photoUrl: phone.photoUrl,
        rearPhotoUrl: phone.rearPhotoUrl,
        priceInr: phone.priceInr,
        releaseYear: phone.releaseYear,
      }];
    });
  }

  async function toggleFavorite(slug: string) {
    if (!session) {
      setAuthOpen(true);
      return;
    }
    const save = !favorites.includes(slug);
    try {
      await updateFavorite(session.token, slug, save);
      setFavorites((current) => save ? [...current, slug] : current.filter((item) => item !== slug));
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) {
        setSession(null);
        setAuthOpen(true);
        return;
      }
      setError(cause instanceof Error ? cause.message : "Could not update saved phones.");
    }
  }

  return (
    <div className="site-shell">
      <header className="topbar">
        <a className="brand-lockup" href="#" aria-label="Mobiquenza home">
          <span className="brand-mark">m<span>.</span></span>
          <span className="brand-name">mobiquenza</span>
        </a>
        <nav className="main-nav" aria-label="Main navigation">
          <a className="nav-active" href="#phones">Phones</a>
          <a href="#accessories">Accessories</a>
        </nav>
        <div className="header-actions">
          <button
            type="button"
            className={`compare-nav-btn ${compareItems.length > 0 ? "has-items" : ""}`}
            onClick={() => setCompareOpen(true)}
            aria-label={`Compare phones (${compareItems.length} selected)`}
          >
            Compare {compareItems.length > 0 && <span className="compare-count-pill">{compareItems.length}</span>}
          </button>
          <button
            type="button"
            className="theme-toggle"
            onClick={() => setTheme((current) => current === "dark" ? "light" : "dark")}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            aria-pressed={theme === "dark"}
            title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          >
            {theme === "dark" ? (
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" /></svg>
            ) : (
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.2 15.1A8.6 8.6 0 0 1 8.9 3.8 8.7 8.7 0 1 0 20.2 15.1Z" /></svg>
            )}
            <span className="theme-label">{theme === "dark" ? "Light" : "Dark"}</span>
          </button>
          <button
            type="button"
            className="account-button"
            onClick={() => session ? setSession(null) : setAuthOpen(true)}
            aria-label={session ? `Sign out (${session.user.email})` : "Sign in"}
            title={session ? "Sign out" : "Sign in"}
          >
            <span className="account-icon">{session ? "✓" : "↗"}</span>
            {session ? session.user.email.split("@")[0] : "Sign in"}
          </button>
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="hero-copy">
            <div className="eyebrow"><span className="eyebrow-dot" /> INDIA SMARTPHONE &amp; ACCESSORY GUIDE</div>
            <h1>Find the phone<br />that <em>fits</em> your life.</h1>
            <p>Filter Indian smartphones by budget, reveal date, 5G support, display speed, RAM, battery, and camera—with matching accessories in one place.</p>
            <div className="hero-actions">
              <a className="hero-cta" href="#phones">Explore collection <span>↘</span></a>
              <a className="hero-secondary" href="#accessories">Accessory finder</a>
            </div>
            <div className="hero-quick-picks" aria-label="Quick discovery filters">
              <span>Quick jump:</span>
              <button type="button" onClick={() => applyQuickPreset("under15")}>Under ₹15k</button>
              <button type="button" onClick={() => applyQuickPreset("15to30")}>₹15k – ₹30k</button>
              <button type="button" onClick={() => applyQuickPreset("5g")}>5G Phones</button>
              <button type="button" onClick={() => applyQuickPreset("2026")}>2026 Releases</button>
            </div>
            <div className="hero-stats">
              <div><strong>{catalogStats ? catalogStats.totalPhones.toLocaleString() : "—"}</strong><span>Catalogued models</span></div>
              <div><strong>{catalogStats?.earliestYear && catalogStats.latestYear ? `${catalogStats.earliestYear}–${catalogStats.latestYear}` : "—"}</strong><span>Catalogue years</span></div>
              <div><strong>{catalogStats ? catalogStats.totalBrands : "—"}</strong><span>Brands covered</span></div>
            </div>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="orbit orbit-one" /><div className="orbit orbit-two" />
            <div className="hero-phone hero-phone-back"><div className="camera-cluster"><i /><i /><i /></div><div className="phone-logo">m</div></div>
            <div className="hero-phone hero-phone-front"><div className="screen-glow" /><div className="screen-time">09:41</div><div className="screen-caption">good things<br />in motion.</div><div className="screen-pill" /></div>
            <div className="float-chip chip-a">120Hz AMOLED <span>↗</span></div>
            <div className="float-chip chip-b">Price &amp; Date Filters <b>✳</b></div>
            <div className="hero-sticker">INDIA<br /><b>2022—NOW</b></div>
          </div>
          <div className="hero-bottom">
            <span>THE RIGHT PHONE IS A PERSONAL THING</span>
            <span>SCROLL TO DISCOVER <b>↓</b></span>
          </div>
        </section>

        <section className="catalog-section" id="phones">
          <div className="section-intro">
            <div>
              <div className="eyebrow dark-eyebrow"><span className="eyebrow-dot" /> THE PHONE EDIT</div>
              <h2>Good phones.<br /><em>Smart decisions.</em></h2>
            </div>
            <p>Dial in exact prices, reveal dates, and hardware specs across every India-market smartphone from 2022 onwards.</p>
          </div>

          <div className="toolbar-row">
            <label className="searchbox">
              <span className="search-icon" aria-hidden="true">⌕</span>
              <input
                value={query}
                onChange={(event) => { setQuery(event.target.value); setPage(1); }}
                placeholder="Search by model, brand, chipset, display or camera…"
                aria-label="Search phones"
              />
              {query && (
                <button
                  type="button"
                  className="search-clear"
                  onClick={() => { setQuery(""); setPage(1); }}
                  aria-label="Clear search"
                >
                  ×
                </button>
              )}
            </label>
            <div className="toolbar-actions">
              <label className="sort-select-wrap">
                <span className="sr-only">Sort phones</span>
                <select value={sort} onChange={(event) => { setSort(event.target.value as PhoneSortOption); setPage(1); }}>
                  <option value="newest">Sort: Latest revealed</option>
                  <option value="oldest">Sort: Oldest revealed</option>
                  <option value="price_asc">Sort: Price low → high</option>
                  <option value="price_desc">Sort: Price high → low</option>
                  <option value="name_asc">Sort: Brand &amp; Model A–Z</option>
                </select>
              </label>
              <button
                type="button"
                className={`filters-toggle ${filtersOpen ? "is-open" : ""}`}
                onClick={() => setFiltersOpen((open) => !open)}
                aria-expanded={filtersOpen}
              >
                Filters {activeChips.length > 0 && <span>{activeChips.length}</span>}
              </button>
            </div>
          </div>

          {activeChips.length > 0 && (
            <div className="active-chips" aria-label="Active filters">
              {activeChips.map((chip) => (
                <button key={chip.id} type="button" className="active-chip" onClick={chip.clear}>
                  {chip.label} <span aria-hidden="true">×</span>
                </button>
              ))}
              <button type="button" className="clear-all-chips" onClick={resetFilters}>Clear all</button>
            </div>
          )}

          <div className="catalog-workspace">
            <aside className={`filter-sidebar ${filtersOpen ? "is-mobile-open" : ""}`} aria-label="Catalog filters">
              <div className="sidebar-header">
                <strong>Refine Catalog</strong>
                {activeChips.length > 0 && (
                  <button type="button" onClick={resetFilters}>Reset all</button>
                )}
              </div>

              <div className="filter-group">
                <span className="filter-label">Price Range (₹ INR)</span>
                <div className="preset-pills">
                  {pricePresets.map((preset) => {
                    const isActive = priceMin === preset.min && priceMax === preset.max;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        className={`preset-pill ${isActive ? "is-active" : ""}`}
                        onClick={() => {
                          setPriceMin(preset.min);
                          setPriceMax(preset.max);
                          setDebouncedPriceMin(preset.min);
                          setDebouncedPriceMax(preset.max);
                          setPage(1);
                        }}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
                <div className="range-inputs">
                  <label>
                    <span>Min ₹</span>
                    <input
                      type="number"
                      min={0}
                      step={500}
                      placeholder="0"
                      value={priceMin}
                      onChange={(event) => { setPriceMin(event.target.value); setPage(1); }}
                    />
                  </label>
                  <label>
                    <span>Max ₹</span>
                    <input
                      type="number"
                      min={0}
                      step={500}
                      placeholder="300000"
                      value={priceMax}
                      onChange={(event) => { setPriceMax(event.target.value); setPage(1); }}
                    />
                  </label>
                </div>
              </div>

              <div className="filter-group">
                <span className="filter-label">Reveal / Launch Date</span>
                <label className="field-select">
                  <span>Release year</span>
                  <select value={year} onChange={(event) => { setYear(event.target.value); setPage(1); }}>
                    {years.map((item) => <option key={item}>{item}</option>)}
                  </select>
                </label>
                <div className="range-inputs date-inputs">
                  <label>
                    <span>From</span>
                    <input
                      type="date"
                      min="2022-01-01"
                      max="2026-12-31"
                      value={dateFrom}
                      onChange={(event) => { setDateFrom(event.target.value); setPage(1); }}
                    />
                  </label>
                  <label>
                    <span>To</span>
                    <input
                      type="date"
                      min="2022-01-01"
                      max="2026-12-31"
                      value={dateTo}
                      onChange={(event) => { setDateTo(event.target.value); setPage(1); }}
                    />
                  </label>
                </div>
              </div>

              <div className="filter-group">
                <span className="filter-label">Brand &amp; Platform</span>
                <label className="field-select">
                  <span>Brand</span>
                  <select value={brand} onChange={(event) => { setBrand(event.target.value); setPage(1); }}>
                    {brandOptions.map((item) => <option key={item}>{item}</option>)}
                  </select>
                </label>
                <div className="segmented-control" role="group" aria-label="Operating system">
                  {[
                    { value: "", label: "All OS" },
                    { value: "android", label: "Android" },
                    { value: "ios", label: "iOS" },
                  ].map((option) => (
                    <button
                      key={option.label}
                      type="button"
                      className={os === option.value ? "is-active" : ""}
                      onClick={() => { setOs(option.value as "" | "android" | "ios"); setPage(1); }}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="filter-group">
                <span className="filter-label">Specs &amp; Capabilities</span>
                <div className="toggle-stack">
                  <label className="toggle-row">
                    <input type="checkbox" checked={network5g} onChange={(event) => { setNetwork5g(event.target.checked); setPage(1); }} />
                    <span>5G connectivity only</span>
                  </label>
                  <label className="toggle-row">
                    <input type="checkbox" checked={hasRearPhoto} onChange={(event) => { setHasRearPhoto(event.target.checked); setPage(1); }} />
                    <span>Rear photos only</span>
                  </label>
                  <label className="toggle-row">
                    <input type="checkbox" checked={hasPhoto} onChange={(event) => { setHasPhoto(event.target.checked); setPage(1); }} />
                    <span>Show only with photo</span>
                  </label>
                </div>
                <div className="spec-select-grid">
                  <label className="field-select">
                    <span>Min RAM</span>
                    <select value={ramMin} onChange={(event) => { setRamMin(event.target.value); setPage(1); }}>
                      <option value="">Any</option>
                      <option value="4">4 GB+</option>
                      <option value="6">6 GB+</option>
                      <option value="8">8 GB+</option>
                      <option value="12">12 GB+</option>
                    </select>
                  </label>
                  <label className="field-select">
                    <span>Min Storage</span>
                    <select value={storageMin} onChange={(event) => { setStorageMin(event.target.value); setPage(1); }}>
                      <option value="">Any</option>
                      <option value="64">64 GB+</option>
                      <option value="128">128 GB+</option>
                      <option value="256">256 GB+</option>
                      <option value="512">512 GB+</option>
                    </select>
                  </label>
                  <label className="field-select">
                    <span>Refresh Rate</span>
                    <select value={refreshRateMin} onChange={(event) => { setRefreshRateMin(event.target.value); setPage(1); }}>
                      <option value="">Any</option>
                      <option value="90">90 Hz+</option>
                      <option value="120">120 Hz+</option>
                      <option value="144">144 Hz+</option>
                    </select>
                  </label>
                  <label className="field-select">
                    <span>Battery</span>
                    <select value={batteryMin} onChange={(event) => { setBatteryMin(event.target.value); setPage(1); }}>
                      <option value="">Any</option>
                      <option value="4000">4,000+ mAh</option>
                      <option value="5000">5,000+ mAh</option>
                      <option value="6000">6,000+ mAh</option>
                      <option value="7000">7,000+ mAh</option>
                    </select>
                  </label>
                </div>
              </div>
            </aside>

            <div className="catalog-results">
              <div className="collection-heading">
                <div><span className="small-rule" /> {loading ? "Loading catalog…" : `${total.toLocaleString()} PHONES MATCHING`}</div>
                <span>SHOWING {firstItem}–{lastItem}</span>
              </div>
              {error && <div className="notice error-notice" role="alert">{error}</div>}
              {loading && <div className="loading-state">Finding your shortlist<span>...</span></div>}
              {!loading && !error && phones.length === 0 && (
                <div className="empty-state">
                  <h3>No phones match your current filters</h3>
                  <p>Try widening your price range, reveal dates, or hardware specs.</p>
                  <button type="button" className="hero-cta" onClick={resetFilters}>Reset all filters</button>
                </div>
              )}
              <div className="phone-grid">
                {phones.map((phone, index) => (
                  <PhoneCard
                    key={phone.slug}
                    phone={phone}
                    index={index}
                    saved={favorites.includes(phone.slug)}
                    compared={compareItems.some((item) => item.slug === phone.slug)}
                    onOpen={() => void openPhone(phone)}
                    onSave={() => void toggleFavorite(phone.slug)}
                    onCompare={() => toggleCompare(phone)}
                  />
                ))}
              </div>
              {!loading && total > pageSize && (
                <nav className="pagination" aria-label="Phone pages">
                  <button type="button" disabled={page === 1} onClick={() => changePage(page - 1)}>← Previous</button>
                  <span>Page {page} of {totalPages}</span>
                  <button type="button" disabled={lastItem >= total} onClick={() => changePage(page + 1)}>Next →</button>
                </nav>
              )}
            </div>
          </div>
        </section>

        <section className="accessory-banner" id="accessories">
          <div className="accessory-illustration" aria-hidden="true">
            <div className="accessory-case"><div /></div>
            <div className="accessory-ring" />
            <div className="accessory-cable"><span /></div>
            <span className="accessory-spark">✳</span>
          </div>
          <div className="accessory-copy">
            <div className="eyebrow"><span className="eyebrow-dot" /> THE LITTLE THINGS THAT MATTER</div>
            <h2>A phone’s only<br />half the <em>story.</em></h2>
            <p>Select any phone above to jump straight to tailored searches for protective cases, tempered glass, fast chargers, and audio gear.</p>
            <button type="button" className="light-cta" onClick={() => document.getElementById("phones")?.scrollIntoView({ behavior: "smooth" })}>Find accessories for a phone <span>↗</span></button>
          </div>
          <span className="banner-index">02 / ACCESSORIES</span>
        </section>
      </main>

      <footer className="footer">
        <a className="brand-lockup" href="#">
          <span className="brand-mark">m<span>.</span></span>
          <span className="brand-name">mobiquenza</span>
        </a>
        <span>ALWAYS VERIFY LIVE STOCK, PRICING &amp; ACCESSORY COMPATIBILITY WITH THE RETAILER BEFORE PURCHASING.</span>
        <span>© {new Date().getFullYear()} MOBIQUENZA</span>
      </footer>

      {compareItems.length > 0 && !compareOpen && (
        <aside className="compare-tray" aria-label="Comparison tray">
          <div className="compare-tray-items">
            {compareItems.map((item) => {
              const thumb = item.rearPhotoUrl || item.photoUrl;
              return (
                <div className="compare-tray-chip" key={item.slug}>
                  {thumb ? (
                    <img src={thumb} alt="" referrerPolicy="no-referrer" />
                  ) : (
                    <span className="compare-tray-dot">{item.brand.slice(0, 1)}</span>
                  )}
                  <span>{item.brand} {item.model}</span>
                  <button
                    type="button"
                    onClick={() => toggleCompare(item)}
                    aria-label={`Remove ${item.brand} ${item.model} from comparison`}
                  >
                    ×
                  </button>
                </div>
              );
            })}
            {compareItems.length < 4 && (
              <span className="compare-tray-hint">
                {compareItems.length === 1 ? "Add 1–3 more phones" : `Up to ${4 - compareItems.length} more`}
              </span>
            )}
          </div>
          <div className="compare-tray-actions">
            <button type="button" className="compare-tray-clear" onClick={() => setCompareItems([])}>Clear</button>
            <button type="button" className="compare-tray-go" onClick={() => setCompareOpen(true)}>
              Compare ({compareItems.length}) ↗
            </button>
          </div>
        </aside>
      )}

      {selected && (
        <PhoneDialog
          phone={selected}
          saved={favorites.includes(selected.slug)}
          compared={compareItems.some((item) => item.slug === selected.slug)}
          compareCount={compareItems.length}
          onClose={closePhone}
          onSave={() => void toggleFavorite(selected.slug)}
          onCompare={() => toggleCompare(selected)}
          onOpenCompare={() => {
            closePhone();
            setCompareOpen(true);
          }}
        />
      )}
      {compareOpen && (
        <CompareDialog
          slugs={compareItems.map((item) => item.slug)}
          favorites={favorites}
          onRemove={(slug) => setCompareItems((current) => current.filter((item) => item.slug !== slug))}
          onAdd={(phone) => addToCompare(phone)}
          onClear={() => setCompareItems([])}
          onClose={() => setCompareOpen(false)}
          onOpenPhone={(phone) => {
            detailRequest.current?.abort();
            setCompareOpen(false);
            setSelected(phone);
          }}
          onToggleFavorite={(slug) => void toggleFavorite(slug)}
          formatPrice={formatPrice}
          formatRevealDate={formatRevealDate}
          formatSpecLabel={formatSpecLabel}
          hiddenAttributeKeys={hiddenAttributeKeys}
        />
      )}
      {authOpen && (
        <AuthDialog
          onClose={() => setAuthOpen(false)}
          onSuccess={(value) => {
            setSession(value);
            setAuthOpen(false);
          }}
        />
      )}
    </div>
  );
}

function PhoneVisual({ phone, index, variant, preferredSrc }: {
  phone: Pick<Phone, "brand" | "model" | "color" | "photoUrl" | "rearPhotoUrl">;
  index: number;
  variant: "card" | "dialog";
  preferredSrc?: string | null;
}) {
  const candidates = useMemo(() => {
    const urls = preferredSrc
      ? [preferredSrc]
      : [phone.rearPhotoUrl, phone.photoUrl];
    return urls.filter((value): value is string => Boolean(value));
  }, [preferredSrc, phone.rearPhotoUrl, phone.photoUrl]);

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setAttempt(0);
  }, [candidates]);

  const activeUrl = candidates[attempt] ?? null;

  if (activeUrl) {
    return (
      <div className={variant === "card" ? "photo-stage" : "dialog-photo-stage"}>
        <img
          src={activeUrl}
          alt={`${phone.brand} ${phone.model}${activeUrl === phone.rearPhotoUrl ? " rear view" : ""}`}
          loading={variant === "card" ? "lazy" : "eager"}
          referrerPolicy="no-referrer"
          onError={() => setAttempt((current) => current + 1)}
        />
      </div>
    );
  }

  if (variant === "dialog") {
    return (
      <div className="dialog-device" style={{ "--phone-color": phone.color } as CSSProperties}>
        <div className="render-camera"><i /><i /><i /></div>
        <span>{phone.brand === "Apple" ? "●" : phone.brand.slice(0, 1)}</span>
      </div>
    );
  }

  return (
    <div className={`product-render render-${index % 4}`} style={{ "--phone-color": phone.color } as CSSProperties}>
      <div className="render-camera"><i /><i /><i /></div>
      <div className="render-brand">{phone.brand === "Apple" ? "●" : phone.brand.slice(0, 1)}</div>
      <div className="render-screen"><div className="render-wallpaper" /><span className="render-time">9:41</span><span className="render-dock" /></div>
    </div>
  );
}

function PhoneCard({ phone, index, saved, compared, onOpen, onSave, onCompare }: {
  phone: Phone;
  index: number;
  saved: boolean;
  compared: boolean;
  onOpen: () => void;
  onSave: () => void;
  onCompare: () => void;
}) {
  const hasPhoto = Boolean(phone.rearPhotoUrl || phone.photoUrl);
  const hasRearPhoto = Boolean(phone.rearPhotoUrl);
  const dateBadge = formatRevealDate(phone.launchDate, phone.releaseYear);

  return (
    <article
      className={`phone-card card-${index % 4}`}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen();
        }
      }}
      tabIndex={0}
      role="button"
      aria-label={`View ${phone.brand} ${phone.model}`}
    >
      <div className={`card-visual ${hasPhoto ? "has-photo" : ""}`}>
        <span className="card-year">{dateBadge}</span>
        {hasRearPhoto && <span className="rear-badge">REAR</span>}
        <button
          type="button"
          className={`save-button ${saved ? "is-saved" : ""}`}
          onClick={(event) => { event.stopPropagation(); onSave(); }}
          aria-label={saved ? "Remove from saved phones" : "Save phone"}
        >
          {saved ? "♥" : "♡"}
        </button>
        <button
          type="button"
          className={`compare-chip-btn ${compared ? "is-selected" : ""}`}
          onClick={(event) => { event.stopPropagation(); onCompare(); }}
          aria-pressed={compared}
          aria-label={compared ? `Remove ${phone.model} from comparison` : `Compare ${phone.model}`}
        >
          {compared ? "✓ Comparing" : "+ Compare"}
        </button>
        <PhoneVisual phone={phone} index={index} variant="card" />
      </div>
      <div className="card-info">
        <div className="card-maker">{phone.brand.toUpperCase()}</div>
        <div className="card-title-row"><h3>{phone.model}</h3><span className="card-arrow">↗</span></div>
        <p>{phone.summary}</p>
        <div className="card-meta">
          <span className="card-chipset" title={phone.specs.chipset ?? "Specifications listed"}>{phone.specs.chipset ?? "Full specifications"}</span>
          <span className="card-price">
            {phone.priceInr === null ? "Price N/A" : formatPrice(phone.priceInr)}
          </span>
        </div>
      </div>
    </article>
  );
}

function PhoneDialog({ phone, saved, compared, compareCount, onClose, onSave, onCompare, onOpenCompare }: {
  phone: PhoneDetail;
  saved: boolean;
  compared: boolean;
  compareCount: number;
  onClose: () => void;
  onSave: () => void;
  onCompare: () => void;
  onOpenCompare: () => void;
}) {
  const [phoneLinks, setPhoneLinks] = useState<RetailerLink[]>([]);
  const [accessoryLinks, setAccessoryLinks] = useState<Record<string, RetailerLink[]>>({});
  const [photoView, setPhotoView] = useState<"rear" | "product">(phone.rearPhotoUrl ? "rear" : "product");
  const [error, setError] = useState("");

  useEffect(() => {
    setPhotoView(phone.rearPhotoUrl ? "rear" : "product");
  }, [phone.slug, phone.rearPhotoUrl]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    let active = true;
    getRetailerLinks(`${phone.brand} ${phone.model}`)
      .then((links) => active && setPhoneLinks(links))
      .catch((cause: unknown) => active && setError(cause instanceof Error ? cause.message : "Could not load retailer links."));
    Promise.all(phone.accessories.map(async (accessory) => [
      accessory.slug,
      await getRetailerLinks(`${phone.brand} ${phone.model} ${accessory.category}`),
    ] as const))
      .then((entries) => active && setAccessoryLinks(Object.fromEntries(entries)))
      .catch((cause: unknown) => active && setError(cause instanceof Error ? cause.message : "Could not load accessory links."));
    return () => { active = false; };
  }, [phone]);

  const visibleAttributes = useMemo(
    () => Object.entries(phone.attributes).filter(([key]) => !hiddenAttributeKeys.has(key)),
    [phone.attributes],
  );

  const highlightSpecs = useMemo(() => ([
    { label: "Display", value: phone.specs.display || phone.attributes.display_type || "—" },
    { label: "Processor", value: phone.specs.chipset || phone.attributes.chipset || "—" },
    { label: "Camera", value: phone.specs.rearCamera || phone.attributes.rear_cameras || "—" },
    { label: "Battery", value: phone.specs.battery || (phone.attributes.battery_capacity_mah ? `${phone.attributes.battery_capacity_mah} mAh` : "—") },
  ]), [phone]);

  const activeModalPhoto = photoView === "rear" ? phone.rearPhotoUrl ?? phone.photoUrl : phone.photoUrl ?? phone.rearPhotoUrl;
  const showingRear = Boolean(phone.rearPhotoUrl && activeModalPhoto === phone.rearPhotoUrl);
  const rearAuthor = phone.attributes.rear_photo_author;
  const rearLicense = phone.attributes.rear_photo_license;
  const rearLicenseUrl = phone.attributes.rear_photo_license_url;
  const rearSourcePage = phone.attributes.rear_photo_source_page;

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="phone-dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
        <button type="button" className="modal-close" onClick={onClose} aria-label="Close">×</button>
        <div className="dialog-top">
          <div className={`dialog-visual ${activeModalPhoto ? "has-photo" : ""}`}>
            <PhoneVisual phone={phone} index={0} variant="dialog" preferredSrc={activeModalPhoto} />
            {phone.rearPhotoUrl && phone.photoUrl && (
              <div className="dialog-photo-tabs" role="group" aria-label="Photo angle">
                <button
                  type="button"
                  className={showingRear ? "is-active" : ""}
                  onClick={() => setPhotoView("rear")}
                >
                  Rear view
                </button>
                <button
                  type="button"
                  className={!showingRear ? "is-active" : ""}
                  onClick={() => setPhotoView("product")}
                >
                  Product photo
                </button>
              </div>
            )}
            {showingRear && (rearAuthor || rearLicense) && (
              <div className="rear-credit">
                {rearAuthor && <span>Photo: {rearAuthor}</span>}
                {rearLicense && (
                  rearLicenseUrl ? (
                    <a href={rearLicenseUrl} target="_blank" rel="noreferrer">{rearLicense}</a>
                  ) : (
                    <span>{rearLicense}</span>
                  )
                )}
                {rearSourcePage && (
                  <a href={rearSourcePage} target="_blank" rel="noreferrer">Wikimedia ↗</a>
                )}
              </div>
            )}
          </div>
          <div className="dialog-summary">
            <div className="eyebrow dark-eyebrow"><span className="eyebrow-dot" /> {formatRevealDate(phone.launchDate, phone.releaseYear)} · {phone.category.toUpperCase()}</div>
            <h2 id="dialog-title">{phone.brand}<br /><em>{phone.model}</em></h2>
            <p>{phone.summary}</p>
            <div className="dialog-actions-row">
              <button type="button" className={`save-detail ${saved ? "is-saved" : ""}`} onClick={onSave}>
                {saved ? "♥ Saved" : "♡ Save phone"}
              </button>
              <button type="button" className={`save-detail ${compared ? "is-saved" : ""}`} onClick={onCompare}>
                {compared ? "✓ In comparison" : "+ Add to compare"}
              </button>
              {compareCount >= 2 && (
                <button type="button" className="save-detail" onClick={onOpenCompare}>
                  Compare ({compareCount}) ↗
                </button>
              )}
              {phone.manufacturerUrl && (
                <a className="manufacturer-link" href={phone.manufacturerUrl} target="_blank" rel="noreferrer">Official brand page ↗</a>
              )}
            </div>
            <div className="price-callout">
              <span className="price-callout-label">India Price</span>
              <strong>{phone.priceInr === null ? phone.priceInformation || "Undisclosed" : formatPrice(phone.priceInr)}</strong>
              {phone.launchDate && <span className="price-callout-date">Revealed {formatRevealDate(phone.launchDate, phone.releaseYear)}</span>}
            </div>
            <div className="detail-buy">
              <span>SEARCH INDIAN RETAILERS</span>
              {phoneLinks.map((link) => <a key={link.retailer} href={link.url} target="_blank" rel="noreferrer">{link.label} <b>↗</b></a>)}
              {phoneLinks.length === 0 && <small>Loading retailer links…</small>}
            </div>
          </div>
        </div>
        <div className="dialog-highlights">
          {highlightSpecs.map((item) => (
            <div className="highlight-tile" key={item.label}>
              <span>{item.label}</span>
              <strong>{item.value}</strong>
            </div>
          ))}
        </div>
        <div className="dialog-specs">
          <div className="dialog-section-title"><span>KEY SPECIFICATIONS</span><span>HARDWARE &amp; FEATURES</span></div>
          {phone.launchDate && <div className="spec-row"><span>India reveal date</span><strong>{formatRevealDate(phone.launchDate, phone.releaseYear)}</strong></div>}
          {visibleAttributes.map(([label, value]) => (
            <div className="spec-row" key={label}><span>{formatSpecLabel(label)}</span><strong>{renderAttributeValue(label, value)}</strong></div>
          ))}
          {phone.detailedSpecifications.length > 0 && (
            <>
              <div className="dialog-section-title detailed-spec-title"><span>COMPLETE SPECIFICATIONS</span><span>{phone.detailedSpecifications.length} FIELDS</span></div>
              {phone.detailedSpecifications.map((specification, index) => (
                <div className="spec-row" key={`${specification.label}-${index}`}>
                  <span>{specification.label === "-" ? "Other" : formatSpecLabel(specification.label)}</span>
                  <strong>{specification.value}</strong>
                </div>
              ))}
            </>
          )}
        </div>
        <div className="dialog-accessories">
          <div className="dialog-section-title"><span>ACCESSORY MATCHER</span><span>SEARCH BY MODEL</span></div>
          <div className="accessory-list">
            {phone.accessories.map((accessory) => (
              <AccessoryRow key={accessory.slug} accessory={accessory} links={accessoryLinks[accessory.slug] ?? []} phone={phone} />
            ))}
          </div>
        </div>
        {error && <div className="notice error-notice">{error}</div>}
        <p className="affiliate-note">Retailer links open live search results; confirm current pricing, stock, and accessory fit with the seller before buying.</p>
      </section>
    </div>
  );
}

function AccessoryRow({ accessory, links, phone }: { accessory: Accessory; links: RetailerLink[]; phone: PhoneDetail }) {
  return (
    <div className="accessory-row">
      <div className="accessory-icon">{accessory.category === "Case" ? "▱" : accessory.category === "Charger" ? "ϟ" : accessory.category === "Audio" ? "◖" : "◉"}</div>
      <div className="accessory-description"><strong>{accessory.name}</strong><span>{accessory.description}</span></div>
      <div className="accessory-links">
        {links.length ? links.map((link) => <a key={link.retailer} href={link.url} target="_blank" rel="noreferrer" aria-label={`${link.label} for ${phone.model}`}>{link.retailer === "Amazon India" ? "AMAZON ↗" : "FLIPKART ↗"}</a>) : <span>Loading…</span>}
      </div>
    </div>
  );
}

function AuthDialog({ onClose, onSuccess }: { onClose: () => void; onSuccess: (session: Session) => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      onSuccess(await authenticate(email, password, mode));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="auth-dialog" role="dialog" aria-modal="true" aria-labelledby="auth-title">
        <button type="button" className="modal-close" onClick={onClose} aria-label="Close">×</button>
        <div className="eyebrow dark-eyebrow"><span className="eyebrow-dot" /> YOUR PERSONAL SHORTLIST</div>
        <h2 id="auth-title">{mode === "login" ? "Welcome back." : "Make it yours."}</h2>
        <p>Sign in to keep your favorite phones close.</p>
        <div className="auth-tabs">
          <button type="button" className={mode === "login" ? "selected" : ""} onClick={() => { setMode("login"); setError(""); }}>Sign in</button>
          <button type="button" className={mode === "register" ? "selected" : ""} onClick={() => { setMode("register"); setError(""); }}>Create account</button>
        </div>
        <form onSubmit={(event) => void submit(event)}>
          <label>Email address<input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
          <label>Password<input type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={mode === "register" ? 12 : 1} required value={password} onChange={(event) => setPassword(event.target.value)} />
            {mode === "register" && <small>Use at least 12 characters.</small>}
          </label>
          {error && <div className="notice error-notice" role="alert">{error}</div>}
          <button className="auth-submit" disabled={busy}>{busy ? "One moment…" : mode === "login" ? "Sign in" : "Create account"} <span>↗</span></button>
        </form>
        <small className="auth-security">Your password is protected with a one-way password hash.</small>
      </section>
    </div>
  );
}

function formatSpecLabel(value: string): string {
  return value
    .replace(/[_-]+/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/^./, (letter) => letter.toUpperCase());
}

function formatPrice(value: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value);
}

function formatRevealDate(launchDate: string | null, releaseYear: number): string {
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

function renderAttributeValue(label: string, value: string): ReactNode {
  if (label === "manufacturer_reference_urls") {
    const urls = value
      .split(";")
      .map((url) => url.trim())
      .filter((url) => /^https?:\/\//i.test(url));
    return urls.map((url, index) => (
      <span className="attribute-reference" key={`${url}-${index}`}>
        <a href={url} target="_blank" rel="noreferrer">Manufacturer page {index + 1} ↗</a>
      </span>
    ));
  }
  return value;
}

export default App;
