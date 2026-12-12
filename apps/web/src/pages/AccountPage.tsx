import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, Download, GitCompare, Heart, LogOut, Trash2 } from "lucide-react";
import {
  deleteAccount,
  deletePriceAlert,
  exportAccountData,
  getPriceAlerts,
  getSavedComparisons,
  logoutAllDevices,
} from "../api.js";
import { useAppState } from "../context/AppStateContext.js";
import { formatPriceInr } from "../utils/format.js";

export function AccountPage() {
  const { session, setAuthOpen, signOut, favorites, recentlyViewed, showToast } = useAppState();
  const [comparisons, setComparisons] = useState<Array<{ id: string; title: string; slugs: string[]; createdAt: string }>>([]);
  const [alerts, setAlerts] = useState<Array<{ id: string; phoneSlug: string; targetPriceInr: number; active: boolean; createdAt: string }>>([]);

  useEffect(() => {
    if (!session) return;
    getSavedComparisons().then((r) => setComparisons(r.items)).catch(() => undefined);
    getPriceAlerts().then((r) => setAlerts(r.items)).catch(() => undefined);
  }, [session]);

  async function handleExport() {
    if (!session) return;
    const data = await exportAccountData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "mobiquenza-account-data.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleDeleteAccount() {
    if (!session || !window.confirm("Permanently delete your MOBIQUENZA account and saved data?")) return;
    await deleteAccount();
    await signOut();
    showToast("Account deleted.");
  }

  if (!session) {
    return (
      <div className="container page-section">
        <div className="surface-card" style={{ textAlign: "center", padding: 48 }}>
          <h1>My MOBIQUENZA</h1>
          <p style={{ color: "var(--text-secondary)" }}>Sign in to sync your saved phones, comparisons, and price drop alerts across devices.</p>
          <button type="button" className="btn btn-primary" onClick={() => setAuthOpen(true)}>Sign in or create account</button>
        </div>
      </div>
    );
  }

  return (
    <div className="container page-section" style={{ display: "grid", gap: 24 }}>
      <div className="section-head">
        <div>
          <h1>My MOBIQUENZA</h1>
          <p>Signed in as <strong>{session.user.email}</strong></p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="btn btn-secondary" onClick={() => void handleExport()}>
            <Download size={14} /> Export data
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => void signOut()}>
            <LogOut size={14} /> Sign out
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => void logoutAllDevices().then(() => signOut()).then(() => showToast("Signed out of all devices."))}
          >
            Sign out all devices
          </button>
          <button type="button" className="btn btn-ghost" style={{ color: "var(--danger)" }} onClick={() => void handleDeleteAccount()}>
            <Trash2 size={14} /> Delete account
          </button>
        </div>
      </div>

      <div className="bento-grid">
        <div className="bento-tile">
          <strong><Heart size={15} /> Saved Smartphones</strong>
          <span>{favorites.length} model(s)</span>
          <div style={{ display: "grid", gap: 6, marginTop: 6 }}>
            {favorites.map((slug) => (
              <Link key={slug} to={`/phones/${slug}`} style={{ fontSize: 12.5, color: "var(--primary)" }}>{slug}</Link>
            ))}
          </div>
        </div>

        <div className="bento-tile">
          <strong><GitCompare size={15} /> Saved Comparisons</strong>
          <span>{comparisons.length} saved</span>
          <div style={{ display: "grid", gap: 6, marginTop: 6 }}>
            {comparisons.map((c) => (
              <Link key={c.id} to={`/compare?phones=${encodeURIComponent(c.slugs.join(","))}`} style={{ fontSize: 12.5, color: "var(--primary)" }}>
                {c.title} ({c.createdAt})
              </Link>
            ))}
          </div>
        </div>

        <div className="bento-tile">
          <strong><Bell size={15} /> Price Drop Alerts</strong>
          <span>{alerts.length} active alert(s)</span>
          <div style={{ display: "grid", gap: 6, marginTop: 6 }}>
            {alerts.map((a) => (
              <div key={a.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12.5 }}>
                <Link to={`/phones/${a.phoneSlug}`} style={{ color: "var(--primary)" }}>{a.phoneSlug} ≤ {formatPriceInr(a.targetPriceInr)}</Link>
                <button type="button" className="btn btn-ghost" style={{ padding: 2 }} onClick={() => void deletePriceAlert(a.id).then(() => setAlerts((curr) => curr.filter((x) => x.id !== a.id)))}>
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="bento-tile">
          <strong>Recently Viewed</strong>
          <span>{recentlyViewed.length} phone(s)</span>
          <div style={{ display: "grid", gap: 6, marginTop: 6 }}>
            {recentlyViewed.map((r) => (
              <Link key={r.slug} to={`/phones/${r.slug}`} style={{ fontSize: 12.5, color: "var(--primary)" }}>{r.brand} {r.model}</Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
