import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import type { Phone, UpgradeAdvisorResponse } from "@mobiquenza/contracts";
import { getPhones, getUpgradeAnalysis } from "../api.js";

export function UpgradeAdvisorPage() {
  const [searchParams] = useSearchParams();
  const [currentQ, setCurrentQ] = useState("");
  const [targetQ, setTargetQ] = useState("");
  const [currentResults, setCurrentResults] = useState<Phone[]>([]);
  const [targetResults, setTargetResults] = useState<Phone[]>([]);
  const [currentSlug, setCurrentSlug] = useState(searchParams.get("currentSlug") || "");
  const [targetSlug, setTargetSlug] = useState(searchParams.get("targetSlug") || "");
  const [analysis, setAnalysis] = useState<UpgradeAdvisorResponse | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!currentQ.trim()) return;
    getPhones({ q: currentQ.trim(), pageSize: 5 }).then((r) => setCurrentResults(r.items)).catch(() => undefined);
  }, [currentQ]);

  useEffect(() => {
    if (!targetQ.trim()) return;
    getPhones({ q: targetQ.trim(), pageSize: 5 }).then((r) => setTargetResults(r.items)).catch(() => undefined);
  }, [targetQ]);

  async function analyze() {
    if (!currentSlug || !targetSlug) return;
    setLoading(true);
    try {
      setAnalysis(await getUpgradeAnalysis(currentSlug, targetSlug));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="container page-section">
      <div className="section-head">
        <div>
          <h1>Smartphone Upgrade Advisor</h1>
          <p>Compare your current phone against a candidate upgrade — we tell you honestly when keeping your current phone makes more sense.</p>
        </div>
      </div>

      <div className="surface-card" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16, marginBottom: 24 }}>
        <div className="field">
          <label htmlFor="ua-cur">Your Current Smartphone</label>
          <input id="ua-cur" className="input" value={currentQ} onChange={(e) => setCurrentQ(e.target.value)} placeholder="Search current phone…" />
          {currentResults.length > 0 && (
            <select className="input" value={currentSlug} onChange={(e) => setCurrentSlug(e.target.value)}>
              <option value="">Select from results…</option>
              {currentResults.map((p) => <option key={p.slug} value={p.slug}>{p.brand} {p.model} ({p.releaseYear})</option>)}
            </select>
          )}
        </div>

        <div className="field">
          <label htmlFor="ua-tgt">Candidate Upgrade</label>
          <input id="ua-tgt" className="input" value={targetQ} onChange={(e) => setTargetQ(e.target.value)} placeholder="Search target phone…" />
          {targetResults.length > 0 && (
            <select className="input" value={targetSlug} onChange={(e) => setTargetSlug(e.target.value)}>
              <option value="">Select from results…</option>
              {targetResults.map((p) => <option key={p.slug} value={p.slug}>{p.brand} {p.model} ({p.releaseYear})</option>)}
            </select>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "flex-end" }}>
          <button type="button" className="btn btn-primary" onClick={() => void analyze()} disabled={!currentSlug || !targetSlug || loading}>
            <ArrowUpRight size={15} /> {loading ? "Analyzing…" : "Analyze upgrade"}
          </button>
        </div>
      </div>

      {analysis && (
        <div className="surface-card" style={{ display: "grid", gap: 16 }}>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <span className={`pill ${analysis.recommendation === "upgrade" ? "pill-verified" : analysis.recommendation === "keep_current" ? "pill-warn" : ""}`}>
              Verdict: {analysis.recommendation.replace("_", " ").toUpperCase()}
            </span>
            <strong>{analysis.summary}</strong>
          </div>

          <table className="spec-table">
            <thead>
              <tr>
                <th>Aspect</th>
                <th>{analysis.currentPhone.model}</th>
                <th>{analysis.targetPhone.model}</th>
                <th>Assessment</th>
              </tr>
            </thead>
            <tbody>
              {analysis.differences.map((d) => (
                <tr key={d.aspect}>
                  <th>{d.aspect}</th>
                  <td>{d.currentValue}</td>
                  <td>{d.targetValue}</td>
                  <td>
                    <span className={`pill ${d.verdict === "upgrade" ? "pill-verified" : d.verdict === "downgrade" ? "pill-danger" : ""}`} style={{ marginRight: 8 }}>
                      {d.verdict}
                    </span>
                    <span style={{ color: "var(--text-secondary)", fontSize: 12.5 }}>{d.note}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
