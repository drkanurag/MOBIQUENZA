import { useEffect, useMemo, useState } from "react";
import type { Phone, PhoneDetail, RetailerLink } from "@mobiquenza/contracts";
import { comparePhones, getPhones, getRetailerLinks } from "./api.js";

type CompareDialogProps = {
  slugs: string[];
  favorites: string[];
  onRemove: (slug: string) => void;
  onAdd: (phone: Phone) => void;
  onClear: () => void;
  onClose: () => void;
  onOpenPhone: (phone: PhoneDetail) => void;
  onToggleFavorite: (slug: string) => void;
  formatPrice: (value: number) => string;
  formatRevealDate: (launchDate: string | null, releaseYear: number) => string;
  formatSpecLabel: (value: string) => string;
  hiddenAttributeKeys: Set<string>;
};

type CompareRow = {
  key: string;
  label: string;
  values: string[];
  bestIndices?: number[];
  badgeLabel?: string;
};

const priorityAttributeOrder = [
  "chipset",
  "cpu",
  "gpu",
  "ram",
  "storage",
  "storage_type",
  "expandable_storage",
  "available_configurations",
  "display_size_inches",
  "display_type",
  "display_resolution",
  "refresh_rate_hz",
  "screen_brightness",
  "screen_protection",
  "rear_cameras",
  "front_camera",
  "rear_video",
  "front_video",
  "battery_capacity_mah",
  "battery_type",
  "wired_charging",
  "wireless_charging",
  "operating_system",
  "os_updates",
  "security_updates",
  "network_support",
  "india_5g_bands",
  "sim_slots",
  "esim",
  "wifi",
  "bluetooth",
  "nfc",
  "usb_port",
  "headphone_jack",
  "fingerprint",
  "water_dust_rating",
  "height_mm",
  "width_mm",
  "thickness_mm",
  "weight_g",
  "colours",
];

function extractMaxNumber(text: string | undefined, unitMultiplier?: (unit: string) => number): number | null {
  if (!text) return null;
  const matches = [...text.matchAll(/(\d+(?:\.\d+)?)\s*(TB|GB|Hz|mAh|W|g)?/gi)];
  let best: number | null = null;
  for (const m of matches) {
    const num = Number(m[1]);
    if (!Number.isFinite(num)) continue;
    const mult = unitMultiplier ? unitMultiplier((m[2] ?? "").toUpperCase()) : 1;
    const scaled = num * mult;
    if (best === null || scaled > best) best = scaled;
  }
  return best;
}

function indicesForExtreme(values: Array<number | null>, mode: "min" | "max"): number[] {
  const valid = values.filter((v): v is number => v !== null && Number.isFinite(v));
  if (valid.length < 2) return [];
  const target = mode === "min" ? Math.min(...valid) : Math.max(...valid);
  if (valid.every((v) => v === target)) return [];
  return values.flatMap((v, idx) => (v === target ? [idx] : []));
}

export function CompareDialog({
  slugs,
  favorites,
  onRemove,
  onAdd,
  onClear,
  onClose,
  onOpenPhone,
  onToggleFavorite,
  formatPrice,
  formatRevealDate,
  formatSpecLabel,
  hiddenAttributeKeys,
}: CompareDialogProps) {
  const [phones, setPhones] = useState<PhoneDetail[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [diffOnly, setDiffOnly] = useState(false);
  const [specFilter, setSpecFilter] = useState("");
  const [retailerLinks, setRetailerLinks] = useState<Record<string, RetailerLink[]>>({});

  const [addQuery, setAddQuery] = useState("");
  const [addResults, setAddResults] = useState<Phone[]>([]);
  const [addSearching, setAddSearching] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (slugs.length === 0) {
      setPhones([]);
      return;
    }
    let active = true;
    setLoading(true);
    comparePhones(slugs)
      .then((res) => {
        if (active) {
          setPhones(res.items);
          setError("");
        }
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load phones for comparison.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [slugs]);

  useEffect(() => {
    if (phones.length === 0) return;
    let active = true;
    Promise.all(
      phones.map(async (p) => [p.slug, await getRetailerLinks(`${p.brand} ${p.model}`).catch(() => [])] as const),
    ).then((entries) => {
      if (active) setRetailerLinks(Object.fromEntries(entries));
    });
    return () => { active = false; };
  }, [phones]);

  useEffect(() => {
    const trimmed = addQuery.trim();
    if (!trimmed) {
      setAddResults([]);
      return;
    }
    let active = true;
    setAddSearching(true);
    const timer = window.setTimeout(() => {
      getPhones({ q: trimmed, pageSize: 6 })
        .then((res) => {
          if (active) setAddResults(res.items.filter((item) => !slugs.includes(item.slug)));
        })
        .catch(() => {
          if (active) setAddResults([]);
        })
        .finally(() => {
          if (active) setAddSearching(false);
        });
    }, 220);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [addQuery, slugs]);

  const overviewRows = useMemo<CompareRow[]>(() => {
    if (phones.length === 0) return [];
    const priceNums = phones.map((p) => p.priceInr);
    return [
      {
        key: "price",
        label: "India Price",
        values: phones.map((p) => (p.priceInr === null ? p.priceInformation || "Undisclosed" : formatPrice(p.priceInr))),
        bestIndices: indicesForExtreme(priceNums, "min"),
        badgeLabel: "Lowest",
      },
      {
        key: "priceBasis",
        label: "Price Basis",
        values: phones.map((p) => p.priceBasis || "—"),
      },
      {
        key: "launchDate",
        label: "Reveal / Launch Date",
        values: phones.map((p) => formatRevealDate(p.launchDate, p.releaseYear)),
      },
      {
        key: "availability",
        label: "Market Availability",
        values: phones.map((p) => p.marketAvailabilityStatus || "—"),
      },
      {
        key: "summary",
        label: "Key Summary",
        values: phones.map((p) => p.summary || "—"),
      },
      {
        key: "source",
        label: "Catalog Source",
        values: phones.map((p) => p.sourceName || "—"),
      },
    ];
  }, [phones, formatPrice, formatRevealDate]);

  const attributeRows = useMemo<CompareRow[]>(() => {
    if (phones.length === 0) return [];
    const keySet = new Set<string>();
    for (const phone of phones) {
      for (const k of Object.keys(phone.attributes)) {
        if (!hiddenAttributeKeys.has(k)) keySet.add(k);
      }
    }
    const orderedKeys = [
      ...priorityAttributeOrder.filter((k) => keySet.has(k)),
      ...[...keySet].filter((k) => !priorityAttributeOrder.includes(k)).sort(),
    ];

    return orderedKeys.map((key) => {
      const values = phones.map((p) => p.attributes[key] || "—");
      let bestIndices: number[] | undefined;
      let badgeLabel: string | undefined;

      if (key === "ram") {
        bestIndices = indicesForExtreme(
          phones.map((p) => extractMaxNumber(p.attributes.ram, (u) => (u === "TB" ? 1024 : 1))),
          "max",
        );
        badgeLabel = "Highest";
      } else if (key === "storage") {
        bestIndices = indicesForExtreme(
          phones.map((p) => extractMaxNumber(p.attributes.storage, (u) => (u === "TB" ? 1024 : 1))),
          "max",
        );
        badgeLabel = "Largest";
      } else if (key === "battery_capacity_mah") {
        bestIndices = indicesForExtreme(
          phones.map((p) => extractMaxNumber(p.attributes.battery_capacity_mah)),
          "max",
        );
        badgeLabel = "Largest";
      } else if (key === "refresh_rate_hz") {
        bestIndices = indicesForExtreme(
          phones.map((p) => extractMaxNumber(p.attributes.refresh_rate_hz)),
          "max",
        );
        badgeLabel = "Fastest";
      } else if (key === "display_size_inches") {
        bestIndices = indicesForExtreme(
          phones.map((p) => extractMaxNumber(p.attributes.display_size_inches)),
          "max",
        );
      }

      return {
        key: `attr-${key}`,
        label: formatSpecLabel(key),
        values,
        bestIndices,
        badgeLabel,
      };
    });
  }, [phones, formatSpecLabel, hiddenAttributeKeys]);

  const detailedRows = useMemo<CompareRow[]>(() => {
    if (phones.length === 0) return [];
    const labelMap = new Map<string, string>();
    const perPhoneMaps = phones.map((phone) => {
      const map = new Map<string, string>();
      for (const spec of phone.detailedSpecifications) {
        const norm = spec.label.trim().toLowerCase();
        if (!norm || norm === "-") continue;
        if (!labelMap.has(norm)) labelMap.set(norm, spec.label.trim());
        if (!map.has(norm)) map.set(norm, spec.value);
      }
      return map;
    });

    return Array.from(labelMap.entries()).map(([norm, displayLabel]) => ({
      key: `detail-${norm}`,
      label: formatSpecLabel(displayLabel),
      values: perPhoneMaps.map((m) => m.get(norm) || "—"),
    }));
  }, [phones, formatSpecLabel]);

  const filterRow = (row: CompareRow) => {
    const query = specFilter.trim().toLowerCase();
    if (query) {
      const hay = `${row.label} ${row.values.join(" ")}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    if (diffOnly && phones.length > 1) {
      const unique = new Set(row.values.map((v) => v.trim().toLowerCase()));
      if (unique.size <= 1) return false;
    }
    return true;
  };

  const visibleOverview = useMemo(() => overviewRows.filter(filterRow), [overviewRows, specFilter, diffOnly, phones.length]);
  const visibleAttributes = useMemo(() => attributeRows.filter(filterRow), [attributeRows, specFilter, diffOnly, phones.length]);
  const visibleDetailed = useMemo(() => detailedRows.filter(filterRow), [detailedRows, specFilter, diffOnly, phones.length]);

  const rowDiffers = (row: CompareRow) => phones.length > 1 && new Set(row.values.map((v) => v.trim().toLowerCase())).size > 1;

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="compare-dialog" role="dialog" aria-modal="true" aria-labelledby="compare-dialog-title">
        <button type="button" className="modal-close" onClick={onClose} aria-label="Close comparison">×</button>

        <div className="compare-header">
          <div>
            <div className="eyebrow dark-eyebrow"><span className="eyebrow-dot" /> SIDE-BY-SIDE COMPARISON</div>
            <h2 id="compare-dialog-title">Compare <em>specifications &amp; price.</em></h2>
          </div>

          <div className="compare-controls">
            {slugs.length < 4 && (
              <div className="compare-add-box">
                <input
                  value={addQuery}
                  onChange={(e) => setAddQuery(e.target.value)}
                  placeholder="Add another phone to compare…"
                  aria-label="Search phone to add to comparison"
                />
                {(addResults.length > 0 || addSearching) && addQuery.trim() && (
                  <div className="compare-add-dropdown">
                    {addSearching && <div className="compare-add-empty">Searching…</div>}
                    {!addSearching && addResults.map((item) => (
                      <button
                        key={item.slug}
                        type="button"
                        className="compare-add-option"
                        onClick={() => {
                          onAdd(item);
                          setAddQuery("");
                          setAddResults([]);
                        }}
                      >
                        <div>
                          <strong>{item.brand} {item.model}</strong>
                          <span>{item.releaseYear} · {item.specs.chipset || item.summary}</span>
                        </div>
                        <b>{item.priceInr !== null ? formatPrice(item.priceInr) : "Price N/A"}</b>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="compare-filter-tools">
              <input
                className="compare-spec-search"
                value={specFilter}
                onChange={(e) => setSpecFilter(e.target.value)}
                placeholder="Filter specs (e.g. battery, camera, 5G)…"
                aria-label="Filter comparison rows"
              />
              <label className="compare-diff-toggle">
                <input
                  type="checkbox"
                  checked={diffOnly}
                  onChange={(e) => setDiffOnly(e.target.checked)}
                />
                <span>Differences only</span>
              </label>
              {phones.length > 0 && (
                <button type="button" className="compare-clear-btn" onClick={onClear}>Clear all</button>
              )}
            </div>
          </div>
        </div>

        {error && <div className="notice error-notice" role="alert">{error}</div>}
        {loading && <div className="loading-state">Loading comparison details<span>...</span></div>}

        {!loading && phones.length === 0 && (
          <div className="empty-state" style={{ margin: "24px 32px" }}>
            <h3>No phones selected for comparison</h3>
            <p>Search above or click “+ Compare” on any phone card in the catalog (up to 4 phones).</p>
          </div>
        )}

        {!loading && phones.length > 0 && (
          <div className="compare-table-wrap">
            <table className="compare-table">
              <thead>
                <tr>
                  <th className="compare-label-col">
                    <span>{phones.length} of 4 phones</span>
                    {phones.length < 2 && <small>Add 1+ more phone to compare side by side</small>}
                  </th>
                  {phones.map((phone) => {
                    const imgSrc = phone.rearPhotoUrl || phone.photoUrl;
                    const isSaved = favorites.includes(phone.slug);
                    const links = retailerLinks[phone.slug] ?? [];
                    return (
                      <th key={phone.slug} className="compare-phone-col">
                        <div className="compare-phone-head">
                          <button
                            type="button"
                            className="compare-remove-col"
                            onClick={() => onRemove(phone.slug)}
                            aria-label={`Remove ${phone.brand} ${phone.model} from comparison`}
                          >
                            ×
                          </button>
                          <div className={`compare-thumb ${imgSrc ? "has-photo" : ""}`}>
                            {imgSrc ? (
                              <img src={imgSrc} alt={`${phone.brand} ${phone.model}`} referrerPolicy="no-referrer" />
                            ) : (
                              <span className="compare-thumb-fallback">{phone.brand.slice(0, 1)}</span>
                            )}
                          </div>
                          <div className="compare-head-meta">
                            <span className="compare-brand">{phone.brand.toUpperCase()} · {phone.releaseYear}</span>
                            <h3>{phone.model}</h3>
                            <strong className="compare-head-price">
                              {phone.priceInr === null ? phone.priceInformation || "Price Undisclosed" : formatPrice(phone.priceInr)}
                            </strong>
                          </div>
                          <div className="compare-head-actions">
                            <button type="button" onClick={() => onOpenPhone(phone)}>Full specs</button>
                            <button
                              type="button"
                              className={isSaved ? "is-saved" : ""}
                              onClick={() => onToggleFavorite(phone.slug)}
                            >
                              {isSaved ? "♥ Saved" : "♡ Save"}
                            </button>
                          </div>
                          <div className="compare-head-links">
                            {links.map((link) => (
                              <a key={link.retailer} href={link.url} target="_blank" rel="noreferrer">
                                {link.retailer === "Amazon India" ? "Amazon ↗" : "Flipkart ↗"}
                              </a>
                            ))}
                            {phone.manufacturerUrl && (
                              <a href={phone.manufacturerUrl} target="_blank" rel="noreferrer">Brand ↗</a>
                            )}
                          </div>
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>

              <tbody>
                {visibleOverview.length > 0 && (
                  <tr className="compare-section-row">
                    <th colSpan={phones.length + 1}>PRICING, LAUNCH &amp; OVERVIEW</th>
                  </tr>
                )}
                {visibleOverview.map((row) => (
                  <tr key={row.key} className={rowDiffers(row) ? "is-different" : ""}>
                    <th className="compare-label-col">{row.label}</th>
                    {row.values.map((val, idx) => (
                      <td key={`${row.key}-${phones[idx]!.slug}`} className={row.bestIndices?.includes(idx) ? "is-best" : ""}>
                        {val}
                        {row.bestIndices?.includes(idx) && row.badgeLabel && (
                          <span className="compare-best-badge">{row.badgeLabel}</span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}

                {visibleAttributes.length > 0 && (
                  <tr className="compare-section-row">
                    <th colSpan={phones.length + 1}>KEY HARDWARE &amp; SPECIFICATIONS</th>
                  </tr>
                )}
                {visibleAttributes.map((row) => (
                  <tr key={row.key} className={rowDiffers(row) ? "is-different" : ""}>
                    <th className="compare-label-col">{row.label}</th>
                    {row.values.map((val, idx) => (
                      <td key={`${row.key}-${phones[idx]!.slug}`} className={row.bestIndices?.includes(idx) ? "is-best" : ""}>
                        {val}
                        {row.bestIndices?.includes(idx) && row.badgeLabel && (
                          <span className="compare-best-badge">{row.badgeLabel}</span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}

                {visibleDetailed.length > 0 && (
                  <tr className="compare-section-row">
                    <th colSpan={phones.length + 1}>COMPLETE SOURCED SPECIFICATIONS ({visibleDetailed.length})</th>
                  </tr>
                )}
                {visibleDetailed.map((row) => (
                  <tr key={row.key} className={rowDiffers(row) ? "is-different" : ""}>
                    <th className="compare-label-col">{row.label}</th>
                    {row.values.map((val, idx) => (
                      <td key={`${row.key}-${phones[idx]!.slug}`}>{val}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
