import { useEffect, useState } from "react";
import { ExternalLink, ShieldCheck } from "lucide-react";
import type { AccessoryCompatibilityItem, Phone, RetailerLink } from "@mobiquenza/contracts";
import { getAccessoryCompatibility, getPhones, getRetailerLinks } from "../api.js";

export function AccessoriesPage() {
  const [phoneQuery, setPhoneQuery] = useState("");
  const [phoneMatches, setPhoneMatches] = useState<Phone[]>([]);
  const [selectedPhone, setSelectedPhone] = useState<Phone | null>(null);
  const [items, setItems] = useState<AccessoryCompatibilityItem[]>([]);
  const [linksByCat, setLinksByCat] = useState<Record<string, RetailerLink[]>>({});

  useEffect(() => {
    getAccessoryCompatibility(selectedPhone?.slug).then((r) => setItems(r.items)).catch(() => undefined);
    if (!selectedPhone) {
      setLinksByCat({});
      return;
    }
    Promise.all(
      items.map(async (item) => [
        item.slug,
        await getRetailerLinks(`${selectedPhone.brand} ${selectedPhone.model} ${item.category}`).catch(() => []),
      ] as const),
    ).then((entries) => setLinksByCat(Object.fromEntries(entries)));
  }, [selectedPhone?.slug]);

  useEffect(() => {
    if (!phoneQuery.trim()) {
      setPhoneMatches([]);
      return;
    }
    const t = window.setTimeout(() => {
      getPhones({ q: phoneQuery.trim(), pageSize: 6 }).then((r) => setPhoneMatches(r.items)).catch(() => undefined);
    }, 200);
    return () => window.clearTimeout(t);
  }, [phoneQuery]);

  return (
    <div className="container page-section">
      <div className="section-head">
        <div>
          <h1>Accessory Compatibility Finder</h1>
          <p>Select your smartphone to evaluate hardware compatibility across 15 accessory categories.</p>
        </div>
      </div>

      <div className="surface-card" style={{ marginBottom: 24, display: "grid", gap: 12 }}>
        <div className="field">
          <label htmlFor="acc-phone">Select your smartphone</label>
          <input
            id="acc-phone"
            className="input"
            value={phoneQuery}
            onChange={(e) => setPhoneQuery(e.target.value)}
            placeholder="Search your phone (e.g. OnePlus 15, iPhone 16 Pro Max, Galaxy A55)…"
          />
        </div>
        {phoneMatches.length > 0 && (
          <div className="chip-row">
            {phoneMatches.map((p) => (
              <button
                key={p.slug}
                type="button"
                className={`chip ${selectedPhone?.slug === p.slug ? "is-active" : ""}`}
                onClick={() => { setSelectedPhone(p); setPhoneMatches([]); setPhoneQuery(`${p.brand} ${p.model}`); }}
              >
                {p.brand} {p.model} ({p.releaseYear})
              </button>
            ))}
          </div>
        )}
        {selectedPhone && (
          <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>
            <ShieldCheck size={14} style={{ verticalAlign: "middle", marginRight: 6, color: "var(--success)" }} />
            Evaluating compatibility for <strong>{selectedPhone.brand} {selectedPhone.model}</strong>. Always confirm exact model cut-outs with the seller.
          </div>
        )}
      </div>

      <div className="bento-grid">
        {items.map((item) => (
          <div key={item.slug} className="bento-tile">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <strong>{item.name}</strong>
              <span className={`pill ${item.compatibility === "verified_compatible" ? "pill-verified" : item.compatibility === "incompatible" ? "pill-danger" : ""}`}>
                {item.compatibility.replace("_", " ")}
              </span>
            </div>
            <span>{item.description}</span>
            <span style={{ color: "var(--text-primary)", fontSize: 12 }}>{item.notes}</span>
            {selectedPhone && linksByCat[item.slug] && (
              <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
                {linksByCat[item.slug]!.map((l) => (
                  <a key={l.retailer} href={l.url} target="_blank" rel="noreferrer" className="btn btn-secondary" style={{ padding: "5px 9px", fontSize: 11.5 }}>
                    {l.retailer} <ExternalLink size={11} />
                  </a>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
