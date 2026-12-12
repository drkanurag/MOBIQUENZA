import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ExternalLink } from "lucide-react";
import type { CatalogCoverageRecord, LaunchReviewCandidate } from "@mobiquenza/contracts";
import { getCatalogInfo, getLaunchReview } from "../api.js";
import { useAppState } from "../context/AppStateContext.js";

export function LaunchesPage() {
  const { brands } = useAppState();
  const [candidates, setCandidates] = useState<LaunchReviewCandidate[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [coverage, setCoverage] = useState<CatalogCoverageRecord[]>([]);

  useEffect(() => {
    getCatalogInfo().then((r) => setCoverage(r.items)).catch(() => undefined);
  }, []);

  useEffect(() => {
    getLaunchReview(page, 20)
      .then((r) => {
        setCandidates(r.items);
        setTotal(r.total);
      })
      .catch(() => undefined);
  }, [page]);

  return (
    <div className="container page-section" style={{ display: "grid", gap: 28 }}>
      <div className="section-head">
        <div>
          <h1>Launches, Brands &amp; Source Coverage</h1>
          <p>Models pending India-launch verification are kept separate from the confirmed main catalog.</p>
        </div>
      </div>

      <section className="surface-card">
        <h2 style={{ marginTop: 0 }}>Covered Brands ({brands.length})</h2>
        <div className="chip-row">
          {brands.map((b) => (
            <Link key={b} to={`/phones?brand=${encodeURIComponent(b)}`} className="chip">
              {b}
            </Link>
          ))}
        </div>
      </section>

      <section className="surface-card">
        <h2 style={{ marginTop: 0 }}>Launch-Review Queue ({total})</h2>
        <p style={{ color: "var(--text-secondary)", fontSize: 13 }}>
          These models require editorial verification before entering the confirmed India smartphone catalog.
        </p>
        <table className="spec-table">
          <thead>
            <tr>
              <th>Model</th>
              <th>Year</th>
              <th>Source Date</th>
              <th>Reason</th>
              <th>Source</th>
            </tr>
          </thead>
          <tbody>
            {candidates.map((c, idx) => (
              <tr key={`${c.model}-${idx}`}>
                <td><strong>{c.model}</strong></td>
                <td className="tabular">{c.catalogueYear}</td>
                <td>{c.launchDateText}</td>
                <td>{c.reason}</td>
                <td>
                  <a href={c.sourceUrl} target="_blank" rel="noreferrer" className="btn btn-ghost" style={{ padding: "4px 8px", fontSize: 12 }}>
                    Source <ExternalLink size={12} />
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div style={{ display: "flex", gap: 10, justifyContent: "center", marginTop: 16 }}>
          <button type="button" className="btn btn-secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
          <span className="tabular" style={{ alignSelf: "center", fontSize: 13 }}>Page {page} of {Math.max(1, Math.ceil(total / 20))}</span>
          <button type="button" className="btn btn-secondary" disabled={page * 20 >= total} onClick={() => setPage((p) => p + 1)}>Next</button>
        </div>
      </section>

      {coverage.length > 0 && (
        <section className="surface-card">
          <h2 style={{ marginTop: 0 }}>Source Notes &amp; Workbook Coverage</h2>
          <div style={{ display: "grid", gap: 8 }}>
            {coverage.filter((c) => c.recordType === "note" || c.recordType === "source").map((c) => (
              <div key={c.ordinal} style={{ fontSize: 13, borderBottom: "1px solid var(--border)", paddingBottom: 8 }}>
                <strong>{c.subject}:</strong> {c.detail}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
