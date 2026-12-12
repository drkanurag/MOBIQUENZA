import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Sparkles } from "lucide-react";
import type { RecommendationItem } from "@mobiquenza/contracts";
import { getRecommendations } from "../api.js";
import { useAppState } from "../context/AppStateContext.js";
import { PhoneCard } from "../components/phones/PhoneCard.js";

export function FindMyPhonePage() {
  const [searchParams] = useSearchParams();
  const { brands } = useAppState();
  const [budgetMax, setBudgetMax] = useState("30000");
  const [os, setOs] = useState("");
  const [usage, setUsage] = useState(searchParams.get("usage") || "balanced");
  const [brand, setBrand] = useState("");
  const [compact, setCompact] = useState(false);
  const [results, setResults] = useState<RecommendationItem[] | null>(null);
  const [loading, setLoading] = useState(false);

  async function runFinder(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await getRecommendations({
        budgetMax: budgetMax ? Number(budgetMax) : undefined,
        os: os || undefined,
        usage,
        brand: brand || undefined,
        compact,
        limit: 8,
      });
      setResults(res.items);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="container page-section">
      <div className="section-head">
        <div>
          <h1>Find My Perfect Phone</h1>
          <p>Transparent weighted scoring engine using verified hardware &amp; budget constraints.</p>
        </div>
      </div>

      <form onSubmit={(e) => void runFinder(e)} className="surface-card" style={{ display: "grid", gap: 16, marginBottom: 24 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14 }}>
          <div className="field">
            <label htmlFor="fmp-budget">Max Budget (₹ INR)</label>
            <select id="fmp-budget" className="input" value={budgetMax} onChange={(e) => setBudgetMax(e.target.value)}>
              <option value="15000">Under ₹15,000</option>
              <option value="25000">Under ₹25,000</option>
              <option value="30000">Under ₹30,000</option>
              <option value="50000">Under ₹50,000</option>
              <option value="80000">Under ₹80,000</option>
              <option value="">Any budget</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="fmp-usage">Primary Priority</label>
            <select id="fmp-usage" className="input" value={usage} onChange={(e) => setUsage(e.target.value)}>
              <option value="balanced">Balanced Everyday</option>
              <option value="gaming">Gaming &amp; Performance</option>
              <option value="camera">Camera &amp; Photography</option>
              <option value="battery">Long Battery &amp; Charging</option>
              <option value="compact">Compact Ergonomics</option>
              <option value="value">Value for Money</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="fmp-os">Operating System</label>
            <select id="fmp-os" className="input" value={os} onChange={(e) => setOs(e.target.value)}>
              <option value="">Any OS</option>
              <option value="android">Android</option>
              <option value="ios">iOS (Apple)</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="fmp-brand">Preferred Brand</label>
            <select id="fmp-brand" className="input" value={brand} onChange={(e) => setBrand(e.target.value)}>
              <option value="">All brands</option>
              {brands.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
          <label className="check-row">
            <input type="checkbox" checked={compact} onChange={(e) => setCompact(e.target.checked)} />
            <span>Prefer compact phones (≤ 6.35&quot;)</span>
          </label>
          <button type="submit" className="btn btn-primary" disabled={loading}>
            <Sparkles size={15} /> {loading ? "Scoring catalog…" : "Find best matches"}
          </button>
        </div>
      </form>

      {results && results.length === 0 && (
        <div className="surface-card" style={{ textAlign: "center", padding: 36 }}>
          <h3>No matches met the confidence threshold for these constraints</h3>
          <p style={{ color: "var(--text-secondary)" }}>Try increasing your budget or clearing the brand restriction.</p>
        </div>
      )}

      {results && results.length > 0 && (
        <div style={{ display: "grid", gap: 20 }}>
          {results.map((item) => (
            <div key={item.phone.slug} className="surface-card" style={{ display: "grid", gridTemplateColumns: "280px 1fr", gap: 20, alignItems: "start" }}>
              <PhoneCard phone={item.phone} view="compact" />
              <div style={{ display: "grid", gap: 10 }}>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {item.match !== null && <span className="pill pill-verified">Weighted Match: {item.match}%</span>}
                  <span className="pill">Data Confidence: {item.confidence}%</span>
                </div>
                <div>
                  <strong>Why recommended:</strong>
                  <ul style={{ margin: "6px 0", paddingLeft: 18, color: "var(--text-secondary)", fontSize: 13.5 }}>
                    {item.reasons.length > 0 ? item.reasons.map((r) => <li key={r}>{r}</li>) : <li>Matches your budget and OS filters.</li>}
                  </ul>
                </div>
                {item.disadvantages.length > 0 && (
                  <div>
                    <strong>Trade-offs &amp; caveats:</strong>
                    <ul style={{ margin: "6px 0", paddingLeft: 18, color: "var(--warning)", fontSize: 13.5 }}>
                      {item.disadvantages.map((d) => <li key={d}>{d}</li>)}
                    </ul>
                  </div>
                )}
                <div>
                  <Link to={`/phones/${item.phone.slug}`} className="btn btn-secondary">Inspect full specs</Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
