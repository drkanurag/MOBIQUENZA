import { useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { Grid2X2, LayoutGrid, List, SlidersHorizontal, X } from "lucide-react";
import type { Phone, PhoneSortOption } from "@mobiquenza/contracts";
import { getPhones } from "../api.js";
import { useAppState } from "../context/AppStateContext.js";
import { PhoneCard, PhoneCardSkeleton, type CardViewMode } from "../components/phones/PhoneCard.js";

export function PhonesPage() {
  const { brand: routeBrand } = useParams<{ brand?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { brands: allBrands } = useAppState();
  const [phones, setPhones] = useState<Phone[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [view, setView] = useState<CardViewMode>("detailed");
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const q = searchParams.get("q") ?? "";
  const selectedBrands = useMemo(() => {
    const single = searchParams.get("brand");
    const multi = searchParams.get("brands");
    const resolvedRouteBrand = routeBrand
      ? allBrands.find((b) => b.toLowerCase() === decodeURIComponent(routeBrand).toLowerCase()) ??
        decodeURIComponent(routeBrand)
      : null;
    const list = [
      ...(resolvedRouteBrand ? [resolvedRouteBrand] : []),
      ...(single ? [single] : []),
      ...(multi ? multi.split(",").filter(Boolean) : []),
    ];
    return Array.from(new Set(list));
  }, [routeBrand, allBrands, searchParams]);

  const page = Math.max(1, Number(searchParams.get("page") ?? 1) || 1);
  const sort = (searchParams.get("sort") as PhoneSortOption) || "newest";
  const priceMin = searchParams.get("priceMin") ?? "";
  const priceMax = searchParams.get("priceMax") ?? "";
  const ramMin = searchParams.get("ramMin") ?? "";
  const storageMin = searchParams.get("storageMin") ?? "";
  const batteryMin = searchParams.get("batteryMin") ?? "";
  const refreshRateMin = searchParams.get("refreshRateMin") ?? "";
  const wiredChargingMin = searchParams.get("wiredChargingMin") ?? "";
  const os = (searchParams.get("os") as "" | "android" | "ios") || "";
  const network5g = searchParams.get("network5g") === "true";
  const nfc = searchParams.get("nfc") === "true";
  const esim = searchParams.get("esim") === "true";
  const headphoneJack = searchParams.get("headphoneJack") === "true";
  const wirelessCharging = searchParams.get("wirelessCharging") === "true";
  const withoutNfc = searchParams.get("withoutNfc") === "true";
  const withoutWirelessCharging = searchParams.get("withoutWirelessCharging") === "true";
  const includeArchived = searchParams.get("includeArchived") === "true";
  const compact = searchParams.get("compact") === "true";
  const displayTech = searchParams.get("displayTech") === "amoled" ? "amoled" : undefined;
  const hasPhoto = searchParams.get("hasPhoto") === "true";
  const yearFrom = searchParams.get("yearFrom") ?? "";

  function updateParam(key: string, value: string | null) {
    const next = new URLSearchParams(searchParams);
    if (!value) next.delete(key);
    else next.set(key, value);
    if (key !== "page") next.set("page", "1");
    setSearchParams(next);
  }

  function toggleBrand(brandName: string) {
    const nextList = selectedBrands.includes(brandName)
      ? selectedBrands.filter((b) => b !== brandName)
      : [...selectedBrands, brandName];
    const next = new URLSearchParams(searchParams);
    next.delete("brand");
    if (nextList.length === 0) next.delete("brands");
    else next.set("brands", nextList.join(","));
    next.set("page", "1");
    setSearchParams(next);
  }

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    getPhones(
      {
        q: q || undefined,
        brands: selectedBrands.length > 0 ? selectedBrands : undefined,
        yearFrom: yearFrom ? Number(yearFrom) : undefined,
        priceMin: priceMin ? Number(priceMin) : undefined,
        priceMax: priceMax ? Number(priceMax) : undefined,
        ramMin: ramMin ? Number(ramMin) : undefined,
        storageMin: storageMin ? Number(storageMin) : undefined,
        batteryMin: batteryMin ? Number(batteryMin) : undefined,
        refreshRateMin: refreshRateMin ? Number(refreshRateMin) : undefined,
        wiredChargingMin: wiredChargingMin ? Number(wiredChargingMin) : undefined,
        os: os || undefined,
        network5g: network5g || undefined,
        nfc: nfc || undefined,
        esim: esim || undefined,
        headphoneJack: headphoneJack || undefined,
        wirelessCharging: wirelessCharging || undefined,
        withoutNfc: withoutNfc || undefined,
        withoutWirelessCharging: withoutWirelessCharging || undefined,
        includeArchived: includeArchived || undefined,
        compact: compact || undefined,
        displayTech,
        hasPhoto: hasPhoto || undefined,
        sort,
        page,
        pageSize: 24,
      },
      ctrl.signal,
    )
      .then((res) => {
        setPhones(res.items);
        setTotal(res.total);
        setError("");
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Failed to load catalog.");
      })
      .finally(() => setLoading(false));
    return () => ctrl.abort();
  }, [
    q, selectedBrands, yearFrom, priceMin, priceMax, ramMin, storageMin,
    batteryMin, refreshRateMin, wiredChargingMin, os, network5g, nfc, esim,
    headphoneJack, wirelessCharging, compact, displayTech, hasPhoto, sort, page,
  ]);

  const totalPages = Math.max(1, Math.ceil(total / 24));

  return (
    <div className="container page-section">
      <div className="section-head">
        <div>
          <h1>Smartphones in India</h1>
          <p>{loading ? "Searching catalog…" : `${total.toLocaleString()} smartphones matching your criteria`}</p>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <button type="button" className="btn btn-secondary mobile-filter-btn" onClick={() => setMobileFiltersOpen((v) => !v)}>
            <SlidersHorizontal size={15} /> Filters
          </button>
          <select className="input" style={{ width: "auto" }} value={sort} onChange={(e) => updateParam("sort", e.target.value)} aria-label="Sort phones">
            <option value="newest">Latest revealed</option>
            <option value="oldest">Oldest revealed</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="name_asc">Brand &amp; Model A–Z</option>
          </select>
          <div className="segmented" role="group" aria-label="Card layout">
            <button type="button" className={view === "detailed" ? "is-active" : ""} onClick={() => setView("detailed")} title="Detailed grid">
              <LayoutGrid size={14} />
            </button>
            <button type="button" className={view === "compact" ? "is-active" : ""} onClick={() => setView("compact")} title="Compact grid">
              <Grid2X2 size={14} />
            </button>
            <button type="button" className={view === "list" ? "is-active" : ""} onClick={() => setView("list")} title="List view">
              <List size={14} />
            </button>
          </div>
        </div>
      </div>

      <div className="catalog-layout">
        <aside className={`filter-panel ${mobileFiltersOpen ? "is-open" : ""}`} aria-label="Smartphone filters">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <strong>Filters</strong>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="btn btn-ghost" style={{ padding: "4px 8px", fontSize: 12 }} onClick={() => setSearchParams({})}>
                Reset all
              </button>
              <button type="button" className="btn btn-ghost mobile-filter-btn" style={{ padding: 4 }} onClick={() => setMobileFiltersOpen(false)}>
                <X size={16} />
              </button>
            </div>
          </div>

          <div className="field">
            <label htmlFor="filter-q">Search</label>
            <input id="filter-q" className="input" value={q} onChange={(e) => updateParam("q", e.target.value)} placeholder="Model, chipset, camera…" />
          </div>

          <details className="filter-group" open>
            <summary>Price &amp; Year</summary>
            <div className="filter-group-body">
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <div className="field">
                  <label htmlFor="f-pmin">Min ₹</label>
                  <input id="f-pmin" className="input" type="number" value={priceMin} onChange={(e) => updateParam("priceMin", e.target.value)} placeholder="0" />
                </div>
                <div className="field">
                  <label htmlFor="f-pmax">Max ₹</label>
                  <input id="f-pmax" className="input" type="number" value={priceMax} onChange={(e) => updateParam("priceMax", e.target.value)} placeholder="200000" />
                </div>
              </div>
              <div className="field">
                <label htmlFor="f-year">Released from</label>
                <select id="f-year" className="input" value={yearFrom} onChange={(e) => updateParam("yearFrom", e.target.value)}>
                  <option value="">2022 onwards</option>
                  <option value="2026">2026</option>
                  <option value="2025">2025+</option>
                  <option value="2024">2024+</option>
                  <option value="2023">2023+</option>
                </select>
              </div>
            </div>
          </details>

          <details className="filter-group" open>
            <summary>Platform &amp; Connectivity</summary>
            <div className="filter-group-body">
              <div className="segmented" style={{ width: "100%" }}>
                {[{ v: "", l: "All" }, { v: "android", l: "Android" }, { v: "ios", l: "iOS" }].map((opt) => (
                  <button key={opt.l} type="button" style={{ flex: 1 }} className={os === opt.v ? "is-active" : ""} onClick={() => updateParam("os", opt.v)}>
                    {opt.l}
                  </button>
                ))}
              </div>
              <label className="check-row"><input type="checkbox" checked={network5g} onChange={(e) => updateParam("network5g", e.target.checked ? "true" : null)} /> Listed with 5G support</label>
              <label className="check-row"><input type="checkbox" checked={nfc} onChange={(e) => updateParam("nfc", e.target.checked ? "true" : null)} /> NFC</label>
              <label className="check-row"><input type="checkbox" checked={withoutNfc} onChange={(e) => updateParam("withoutNfc", e.target.checked ? "true" : null)} /> Without NFC</label>
              <label className="check-row"><input type="checkbox" checked={esim} onChange={(e) => updateParam("esim", e.target.checked ? "true" : null)} /> eSIM support</label>
              <label className="check-row"><input type="checkbox" checked={headphoneJack} onChange={(e) => updateParam("headphoneJack", e.target.checked ? "true" : null)} /> 3.5mm headphone jack</label>
              <label className="check-row"><input type="checkbox" checked={withoutWirelessCharging} onChange={(e) => updateParam("withoutWirelessCharging", e.target.checked ? "true" : null)} /> Without wireless charging</label>
              <label className="check-row"><input type="checkbox" checked={includeArchived} onChange={(e) => updateParam("includeArchived", e.target.checked ? "true" : null)} /> Include historical archive</label>
            </div>
          </details>

          <details className="filter-group" open>
            <summary>Performance, Display &amp; Battery</summary>
            <div className="filter-group-body">
              <div className="field">
                <label htmlFor="f-ram">Min RAM</label>
                <select id="f-ram" className="input" value={ramMin} onChange={(e) => updateParam("ramMin", e.target.value)}>
                  <option value="">Any</option>
                  <option value="4">4 GB+</option>
                  <option value="6">6 GB+</option>
                  <option value="8">8 GB+</option>
                  <option value="12">12 GB+</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="f-stor">Min Storage</label>
                <select id="f-stor" className="input" value={storageMin} onChange={(e) => updateParam("storageMin", e.target.value)}>
                  <option value="">Any</option>
                  <option value="64">64 GB+</option>
                  <option value="128">128 GB+</option>
                  <option value="256">256 GB+</option>
                  <option value="512">512 GB+</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="f-bat">Min Battery</label>
                <select id="f-bat" className="input" value={batteryMin} onChange={(e) => updateParam("batteryMin", e.target.value)}>
                  <option value="">Any</option>
                  <option value="4500">4,500+ mAh</option>
                  <option value="5000">5,000+ mAh</option>
                  <option value="6000">6,000+ mAh</option>
                  <option value="7000">7,000+ mAh</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="f-hz">Refresh Rate</label>
                <select id="f-hz" className="input" value={refreshRateMin} onChange={(e) => updateParam("refreshRateMin", e.target.value)}>
                  <option value="">Any</option>
                  <option value="90">90 Hz+</option>
                  <option value="120">120 Hz+</option>
                  <option value="144">144 Hz+</option>
                </select>
              </div>
              <label className="check-row"><input type="checkbox" checked={displayTech === "amoled"} onChange={(e) => updateParam("displayTech", e.target.checked ? "amoled" : null)} /> AMOLED / OLED</label>
              <label className="check-row"><input type="checkbox" checked={compact} onChange={(e) => updateParam("compact", e.target.checked ? "true" : null)} /> Compact (≤ 6.35&quot;)</label>
              <label className="check-row"><input type="checkbox" checked={wirelessCharging} onChange={(e) => updateParam("wirelessCharging", e.target.checked ? "true" : null)} /> Wireless charging</label>
              <label className="check-row"><input type="checkbox" checked={hasPhoto} onChange={(e) => updateParam("hasPhoto", e.target.checked ? "true" : null)} /> With photo only</label>
            </div>
          </details>

          <details className="filter-group">
            <summary>Brands ({selectedBrands.length})</summary>
            <div className="filter-group-body" style={{ maxHeight: 220, overflowY: "auto" }}>
              {allBrands.map((b) => (
                <label key={b} className="check-row">
                  <input type="checkbox" checked={selectedBrands.includes(b)} onChange={() => toggleBrand(b)} />
                  <span>{b}</span>
                </label>
              ))}
            </div>
          </details>
        </aside>

        <div>
          {error && (
            <div role="alert" style={{ padding: 14, borderRadius: 12, background: "var(--danger-soft)", color: "var(--danger)", marginBottom: 16 }}>
              {error}
            </div>
          )}

          <div className={`phone-grid view-${view}`}>
            {loading
              ? Array.from({ length: 8 }).map((_, i) => <PhoneCardSkeleton key={i} />)
              : phones.map((phone) => <PhoneCard key={phone.slug} phone={phone} view={view} />)}
          </div>

          {!loading && phones.length === 0 && (
            <div className="surface-card" style={{ textAlign: "center", padding: 42 }}>
              <h3>No smartphones match these filters</h3>
              <p style={{ color: "var(--text-secondary)" }}>Try widening your budget or clearing one of the hardware constraints.</p>
              <button type="button" className="btn btn-primary" onClick={() => setSearchParams({})}>Reset filters</button>
            </div>
          )}

          {!loading && totalPages > 1 && (
            <nav style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 14, marginTop: 28 }} aria-label="Pagination">
              <button type="button" className="btn btn-secondary" disabled={page <= 1} onClick={() => updateParam("page", String(page - 1))}>
                Previous
              </button>
              <span className="tabular" style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                Page {page} of {totalPages}
              </span>
              <button type="button" className="btn btn-secondary" disabled={page >= totalPages} onClick={() => updateParam("page", String(page + 1))}>
                Next
              </button>
            </nav>
          )}
        </div>
      </div>
    </div>
  );
}
