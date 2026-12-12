import { useEffect, useState } from "react";
import {
  getAdminNewsSources,
  getAdminOverview,
  getOfferAnalytics,
  triggerNewsRefresh,
  updateAdminNewsSource,
  updateReportStatus,
  updateReviewStatus,
} from "../api.js";
import { useAppState } from "../context/AppStateContext.js";

export function AdminPage() {
  const { statistics } = useAppState();
  const [adminKey, setAdminKey] = useState("");
  const [overview, setOverview] = useState<Awaited<ReturnType<typeof getAdminOverview>> | null>(null);
  const [clicks, setClicks] = useState<Array<{ retailer: string; clicks: number }>>([]);
  const [newsSources, setNewsSources] = useState<Awaited<ReturnType<typeof getAdminNewsSources>>["items"]>([]);
  const [error, setError] = useState("");

  function load() {
    setError("");
    getAdminOverview(adminKey || undefined)
      .then(setOverview)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load admin overview"));
    getOfferAnalytics().then((r) => setClicks(r.items)).catch(() => undefined);
    getAdminNewsSources(adminKey || undefined).then((r) => setNewsSources(r.items)).catch(() => undefined);
  }

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="container page-section" style={{ display: "grid", gap: 24 }}>
      <div className="section-head">
        <div>
          <h1>Catalog Data Quality &amp; Admin Overview</h1>
          <p>Live metrics from PostgreSQL across catalog, search queries, correction reports, and retailer analytics.</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <input className="input" style={{ width: 220 }} type="password" value={adminKey} onChange={(e) => setAdminKey(e.target.value)} placeholder="Admin key (if configured)" />
          <button type="button" className="btn btn-secondary" onClick={load}>Refresh</button>
        </div>
      </div>

      {error && <div className="surface-card" style={{ color: "var(--danger)" }}>{error}</div>}

      {statistics && (
        <div className="bento-grid">
          <div className="bento-tile"><strong>Total Phones</strong><span className="tabular">{statistics.totalPhones.toLocaleString()}</span></div>
          <div className="bento-tile"><strong>Total Brands</strong><span className="tabular">{statistics.totalBrands}</span></div>
          <div className="bento-tile"><strong>Specifications</strong><span className="tabular">{statistics.specificationCount.toLocaleString()}</span></div>
          <div className="bento-tile"><strong>Models Listed With 5G</strong><span className="tabular">{statistics.phones5gSupported.toLocaleString()}</span></div>
        </div>
      )}

      {overview && (
        <>
          <div className="bento-grid">
            <div className="bento-tile"><strong>Missing INR Price</strong><span className="tabular">{overview.dataQuality.missingPriceInr}</span></div>
            <div className="bento-tile"><strong>Missing Photo</strong><span className="tabular">{overview.dataQuality.missingPhoto}</span></div>
            <div className="bento-tile"><strong>Unknown 5G Status</strong><span className="tabular">{overview.dataQuality.unknown5g}</span></div>
            <div className="bento-tile"><strong>Missing Brand URL</strong><span className="tabular">{overview.dataQuality.missingManufacturerUrl}</span></div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
            <section className="surface-card">
              <h2 style={{ marginTop: 0 }}>Top Searches</h2>
              {overview.topSearches.length === 0 ? (
                <p style={{ color: "var(--text-secondary)" }}>No search queries recorded yet.</p>
              ) : (
                <table className="spec-table">
                  <tbody>
                    {overview.topSearches.map((s) => (
                      <tr key={s.query}><th>{s.query}</th><td className="tabular">{s.searchCount}</td></tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section className="surface-card">
              <h2 style={{ marginTop: 0 }}>Outbound Retailer Clicks</h2>
              {clicks.length === 0 ? (
                <p style={{ color: "var(--text-secondary)" }}>No outbound clicks recorded yet.</p>
              ) : (
                <table className="spec-table">
                  <tbody>
                    {clicks.map((c) => (
                      <tr key={c.retailer}><th>{c.retailer}</th><td className="tabular">{c.clicks}</td></tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </div>

          <section className="surface-card">
            <h2 style={{ marginTop: 0 }}>Recent Correction Reports ({overview.recentReports.length})</h2>
            {overview.recentReports.length === 0 ? (
              <p style={{ color: "var(--text-secondary)" }}>No correction reports submitted yet.</p>
            ) : (
              <table className="spec-table">
                <tbody>
                  {overview.recentReports.map((r) => (
                    <tr key={r.id}>
                      <th>{r.phoneSlug} · {r.fieldName}</th>
                      <td>
                        <div>{r.reportedIssue} ({r.status}, {r.createdAt})</div>
                        {r.status === "open" && (
                          <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: "4px 10px", fontSize: 12 }}
                              onClick={() => void updateReportStatus(r.id, "resolved", adminKey || undefined).then(load)}
                            >
                              Resolve
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost"
                              style={{ padding: "4px 10px", fontSize: 12 }}
                              onClick={() => void updateReportStatus(r.id, "dismissed", adminKey || undefined).then(load)}
                            >
                              Dismiss
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          {overview.pendingReviews && (
            <section className="surface-card">
              <h2 style={{ marginTop: 0 }}>Pending Review Moderation ({overview.pendingReviews.length})</h2>
              {overview.pendingReviews.length === 0 ? (
                <p style={{ color: "var(--text-secondary)" }}>No pending customer reviews.</p>
              ) : (
                <table className="spec-table">
                  <tbody>
                    {overview.pendingReviews.map((rev) => (
                      <tr key={rev.id}>
                        <th>{rev.phoneSlug} · {rev.authorLabel}</th>
                        <td>
                          <strong>{rev.title}</strong> ({rev.overall}/5) — {rev.body}
                          <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: "4px 10px", fontSize: 12 }}
                              onClick={() => void updateReviewStatus(rev.id, "published", adminKey || undefined).then(load)}
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost"
                              style={{ padding: "4px 10px", fontSize: 12 }}
                              onClick={() => void updateReviewStatus(rev.id, "rejected", adminKey || undefined).then(load)}
                            >
                              Reject
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          )}

          {overview.auditLogs && overview.auditLogs.length > 0 && (
            <section className="surface-card">
              <h2 style={{ marginTop: 0 }}>Recent Admin Audit Log</h2>
              <table className="spec-table">
                <tbody>
                  {overview.auditLogs.map((log) => (
                    <tr key={log.id}>
                      <th>{log.action} · {log.targetType}:{log.targetId}</th>
                      <td>{log.actorEmail} ({log.actorRole}) · {log.createdAt}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {newsSources.length > 0 && (
            <section className="surface-card">
              <div className="section-head" style={{ marginBottom: 12 }}>
                <h2 style={{ margin: 0 }}>News Publisher Registry ({newsSources.length})</h2>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void triggerNewsRefresh(adminKey || undefined).then(() => load())}
                >
                  Trigger Approved Feed Refresh
                </button>
              </div>
              <table className="spec-table">
                <tbody>
                  {newsSources.map((src) => (
                    <tr key={src.id}>
                      <th>{src.name} ({src.provider_type})</th>
                      <td>
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                          <span>Rights: {src.rights_approved ? "Approved" : "Pending"}</span>
                          <span>Enabled: {src.enabled ? "Yes" : "No"}</span>
                          <span>Articles: {src.article_count}</span>
                          <button
                            type="button"
                            className="btn btn-ghost"
                            style={{ padding: "4px 10px", fontSize: 12 }}
                            onClick={() =>
                              void updateAdminNewsSource(
                                src.id,
                                { rightsApproved: !src.rights_approved },
                                adminKey || undefined,
                              ).then(load)
                            }
                          >
                            {src.rights_approved ? "Revoke Rights" : "Approve Rights"}
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost"
                            style={{ padding: "4px 10px", fontSize: 12 }}
                            onClick={() =>
                              void updateAdminNewsSource(
                                src.id,
                                { enabled: !src.enabled },
                                adminKey || undefined,
                              ).then(load)
                            }
                          >
                            {src.enabled ? "Disable" : "Enable"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </>
      )}
    </div>
  );
}
