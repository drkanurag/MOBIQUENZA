import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Bookmark, Download, Plus, Share2, X } from "lucide-react";
import type { Phone, PhoneDetail } from "@mobiquenza/contracts";
import { comparePhones, getPhones, saveComparison } from "../api.js";
import { PhoneSizeOutline } from "../components/comparison/PhoneSizeOutline.js";
import { useAppState } from "../context/AppStateContext.js";
import { formatPriceInr, formatRevealDate, formatSpecLabel, phoneDisplayPrice, priceTypeLabel } from "../utils/format.js";
import { escapeCsvCell } from "../utils/tools.js";

export function ComparePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { compareItems, addToCompare, toggleCompare, clearCompare, session, setAuthOpen, showToast } = useAppState();

  const urlSlugs = useMemo(() => {
    const raw = searchParams.get("phones");
    return raw ? raw.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 4) : [];
  }, [searchParams]);

  const activeSlugs = urlSlugs.length > 0 ? urlSlugs : compareItems.map((i) => i.slug);

  const [phones, setPhones] = useState<PhoneDetail[]>([]);
  const [loading, setLoading] = useState(false);
  const [diffOnly, setDiffOnly] = useState(false);
  const [specFilter, setSpecFilter] = useState("");
  const [addQuery, setAddQuery] = useState("");
  const [addResults, setAddResults] = useState<Phone[]>([]);

  useEffect(() => {
    if (activeSlugs.length === 0) {
      setPhones([]);
      return;
    }
    setLoading(true);
    comparePhones(activeSlugs)
      .then((res) => setPhones(res.items))
      .finally(() => setLoading(false));
  }, [activeSlugs.join(",")]);

  useEffect(() => {
    if (!addQuery.trim()) {
      setAddResults([]);
      return;
    }
    const ctrl = new AbortController();
    const t = window.setTimeout(() => {
      getPhones({ q: addQuery.trim(), pageSize: 6 }, ctrl.signal)
        .then((res) => setAddResults(res.items.filter((i) => !activeSlugs.includes(i.slug))))
        .catch(() => undefined);
    }, 200);
    return () => {
      ctrl.abort();
      window.clearTimeout(t);
    };
  }, [addQuery, activeSlugs.join(",")]);

  function addPhone(p: Phone) {
    if (activeSlugs.length >= 4) {
      showToast("Maximum 4 phones can be compared.");
      return;
    }
    addToCompare(p);
    const next = [...activeSlugs, p.slug];
    setSearchParams({ phones: next.join(",") });
    setAddQuery("");
    setAddResults([]);
  }

  function removePhone(slug: string) {
    const found = compareItems.find((i) => i.slug === slug);
    if (found) toggleCompare(found);
    const next = activeSlugs.filter((s) => s !== slug);
    if (next.length > 0) setSearchParams({ phones: next.join(",") });
    else setSearchParams({});
  }

  // Category-specific neutral highlights (no arbitrary "larger screen = better")
  const summaryInsights = useMemo(() => {
    if (phones.length < 2) return [];
    const insights: Array<{ category: string; text: string }> = [];

    const priced = phones.filter((p) => p.priceInr !== null);
    if (priced.length >= 2) {
      const lowest = priced.reduce((a, b) => ((a.priceInr ?? 0) < (b.priceInr ?? 0) ? a : b));
      insights.push({
        category: "Lowest listed price",
        text: `${lowest.brand} ${lowest.model} (${formatPriceInr(lowest.priceInr!)}) — ${priceTypeLabel(lowest.priceType, lowest.priceInr)}`,
      });
    } else {
      insights.push({ category: "Price comparison", text: "Insufficient INR price data across selected phones." });
    }

    const withRam = phones.filter((p) => p.normalized?.ramMaxGb !== null);
    if (withRam.length >= 2) {
      const maxRam = withRam.reduce((a, b) => ((a.normalized.ramMaxGb ?? 0) > (b.normalized.ramMaxGb ?? 0) ? a : b));
      insights.push({
        category: "Highest RAM capacity",
        text: `${maxRam.brand} ${maxRam.model} (${maxRam.normalized.ramMaxGb} GB max configuration)`,
      });
    }

    const withBat = phones.filter((p) => p.normalized?.batteryMah !== null);
    if (withBat.length >= 2) {
      const maxBat = withBat.reduce((a, b) => ((a.normalized.batteryMah ?? 0) > (b.normalized.batteryMah ?? 0) ? a : b));
      insights.push({
        category: "Largest battery cell",
        text: `${maxBat.brand} ${maxBat.model} (${maxBat.normalized.batteryMah} mAh — actual endurance also depends on chipset & display)`,
      });
    }

    const withDisp = phones.filter((p) => p.normalized?.displayInches !== null);
    if (withDisp.length >= 2) {
      const smallest = withDisp.reduce((a, b) => ((a.normalized.displayInches ?? 99) < (b.normalized.displayInches ?? 99) ? a : b));
      insights.push({
        category: "Most compact display",
        text: `${smallest.brand} ${smallest.model} (${smallest.normalized.displayInches}" — easier one-handed handling)`,
      });
    }

    return insights;
  }, [phones]);

  const attributeKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const p of phones) {
      for (const k of Object.keys(p.attributes)) {
        if (!k.includes("photo") && k !== "source_fields_count") keys.add(k);
      }
    }
    return [...keys];
  }, [phones]);

  const rows = useMemo(() => {
    const base = [
      { key: "price", label: "Price", values: phones.map((p) => `${phoneDisplayPrice(p)} (${priceTypeLabel(p.priceType, p.priceInr)})`) },
      { key: "launch", label: "Reveal / Launch Date", values: phones.map((p) => formatRevealDate(p.launchDate, p.releaseYear)) },
      { key: "5g", label: "5G Support (Normalized)", values: phones.map((p) => p.normalized?.network5gStatus ?? "unknown") },
      ...attributeKeys.map((k) => ({
        key: k,
        label: formatSpecLabel(k),
        values: phones.map((p) => p.attributes[k] || "Unknown"),
      })),
    ];
    return base.filter((row) => {
      if (specFilter.trim() && !`${row.label} ${row.values.join(" ")}`.toLowerCase().includes(specFilter.trim().toLowerCase())) {
        return false;
      }
      if (diffOnly && phones.length > 1) {
        return new Set(row.values.map((v) => v.toLowerCase())).size > 1;
      }
      return true;
    });
  }, [phones, attributeKeys, specFilter, diffOnly]);

  function exportCsv() {
    const header = ["Specification", ...phones.map((p) => `${p.brand} ${p.model}`)].map(escapeCsvCell).join(",");
    const body = rows.map((row) => [row.label, ...row.values].map(escapeCsvCell).join(","));
    const csv = [header, ...body].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "mobiquenza-comparison.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportSummary() {
    const blob = new Blob([JSON.stringify({ generatedAt: new Date().toISOString(), phones, insights: summaryInsights }, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "mobiquenza-comparison.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleSaveComparison() {
    if (!session) {
      setAuthOpen(true);
      return;
    }
    if (phones.length < 2) return;
    await saveComparison(phones.map((p) => p.model).join(" vs "), phones.map((p) => p.slug));
    showToast("Comparison saved to your account");
  }

  return (
    <div className="container page-section">
      <div className="section-head">
        <div>
          <h1>Side-by-side smartphone comparison</h1>
          <p>Compare normalized specifications, pricing labels, and availability across up to 4 phones.</p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="btn btn-secondary" onClick={() => { navigator.clipboard.writeText(window.location.href); showToast("Comparison link copied"); }}>
            <Share2 size={14} /> Share link
          </button>
          <button type="button" className="btn btn-secondary" onClick={exportCsv} disabled={phones.length === 0}>
            <Download size={14} /> CSV
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => window.print()} disabled={phones.length === 0}>
            Print / PDF
          </button>
          <button type="button" className="btn btn-ghost" onClick={exportSummary} disabled={phones.length === 0}>
            JSON
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => void handleSaveComparison()} disabled={phones.length < 2}>
            <Bookmark size={14} /> Save
          </button>
          {phones.length > 0 && (
            <button type="button" className="btn btn-ghost" onClick={() => { clearCompare(); setSearchParams({}); }}>
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Add phone + filter bar */}
      <div className="surface-card" style={{ marginBottom: 20, display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ position: "relative", flex: 1, minWidth: 240, maxWidth: 380 }}>
          <input
            className="input"
            value={addQuery}
            onChange={(e) => setAddQuery(e.target.value)}
            placeholder={activeSlugs.length < 4 ? "Search to add a phone (up to 4)…" : "4 of 4 phones selected"}
            disabled={activeSlugs.length >= 4}
          />
          {addResults.length > 0 && (
            <div style={{ position: "absolute", zIndex: 20, top: "100%", left: 0, right: 0, marginTop: 4, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, boxShadow: "var(--shadow-md)" }}>
              {addResults.map((r) => (
                <button
                  key={r.slug}
                  type="button"
                  onClick={() => addPhone(r)}
                  style={{ width: "100%", padding: "9px 12px", border: 0, borderBottom: "1px solid var(--border)", background: "transparent", display: "flex", justifyContent: "space-between", textAlign: "left" }}
                >
                  <span><Plus size={12} /> {r.brand} {r.model}</span>
                  <span className="tabular">{phoneDisplayPrice(r)}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <input
            className="input"
            style={{ width: 220 }}
            value={specFilter}
            onChange={(e) => setSpecFilter(e.target.value)}
            placeholder="Filter spec rows…"
          />
          <label className="check-row">
            <input type="checkbox" checked={diffOnly} onChange={(e) => setDiffOnly(e.target.checked)} />
            <span>Differences only</span>
          </label>
        </div>
      </div>

      {/* Category-specific contextual insights */}
      {summaryInsights.length > 0 && (
        <div className="bento-grid" style={{ marginBottom: 20 }}>
          {summaryInsights.map((ins) => (
            <div key={ins.category} className="bento-tile">
              <strong>{ins.category}</strong>
              <span>{ins.text}</span>
            </div>
          ))}
        </div>
      )}

      {loading && <div className="skeleton" style={{ height: 320 }} />}

      {!loading && phones.length === 0 && (
        <div className="surface-card" style={{ textAlign: "center", padding: 48 }}>
          <h3>No phones selected for comparison</h3>
          <p style={{ color: "var(--text-secondary)" }}>Search above or click Compare on any phone in the catalog.</p>
          <Link to="/phones" className="btn btn-primary">Browse smartphones</Link>
        </div>
      )}

      {!loading && phones.length > 0 && (
        <div className="compare-wrap">
          <table className="compare-table">
            <thead>
              <tr>
                <th className="sticky-col">Specification</th>
                {phones.map((p) => (
                  <th key={p.slug} style={{ minWidth: 210 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", gap: 8 }}>
                      <Link to={`/phones/${p.slug}`} style={{ fontWeight: 700, fontSize: 15 }}>
                        {p.brand} {p.model}
                      </Link>
                      <button type="button" className="btn btn-ghost" style={{ padding: 4 }} onClick={() => removePhone(p.slug)} aria-label={`Remove ${p.model}`}>
                        <X size={15} />
                      </button>
                    </div>
                    {(p.rearPhotoUrl || p.photoUrl) && (
                      <img
                        src={p.rearPhotoUrl || p.photoUrl || ""}
                        alt={`${p.brand} ${p.model}`}
                        referrerPolicy="no-referrer"
                        style={{ height: 110, margin: "10px auto", objectFit: "contain", background: "#fff", padding: 6, borderRadius: 10 }}
                      />
                    )}
                    <div className="tabular" style={{ color: "var(--primary)", fontWeight: 700 }}>
                      {phoneDisplayPrice(p)}
                    </div>
                    <div style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
                      {priceTypeLabel(p.priceType, p.priceInr)}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const isDiff = phones.length > 1 && new Set(row.values.map((v) => v.toLowerCase())).size > 1;
                return (
                  <tr key={row.key} className={isDiff ? "is-diff" : ""}>
                    <th className="sticky-col">{row.label}</th>
                    {row.values.map((val, i) => (
                      <td key={`${row.key}-${phones[i]!.slug}`}>{val}</td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {phones.length > 0 && <PhoneSizeOutline phones={phones} />}
    </div>
  );
}
