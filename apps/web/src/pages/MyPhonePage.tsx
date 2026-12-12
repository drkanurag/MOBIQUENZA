import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Newspaper, ShieldCheck, Smartphone, Wrench } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import {
  getAccessoryCompatibility,
  getNewsArticles,
  getPhone,
  getPhones,
  getPhoneSoftwareSupport,
  getUserPreferences,
  updateUserPreferences,
} from "../api.js";
import { useAppState } from "../context/AppStateContext.js";

const GUEST_MY_PHONE_KEY = "mobiquenza-my-phone";

export function MyPhonePage() {
  const { session, showToast } = useAppState();
  const [search, setSearch] = useState("");
  const [selectedSlug, setSelectedSlug] = useState<string>(() => window.localStorage.getItem(GUEST_MY_PHONE_KEY) ?? "");

  useEffect(() => {
    document.title = "My Smartphone — Ownership Hub | MOBIQUENZA";
    if (!session) return;
    getUserPreferences()
      .then((prefs) => {
        if (prefs.currentPhoneSlug) setSelectedSlug(prefs.currentPhoneSlug);
      })
      .catch(() => undefined);
  }, [session]);

  const { data: searchResults } = useQuery({
    queryKey: ["my-phone-search", search],
    queryFn: ({ signal }) => getPhones({ q: search, pageSize: 8 }, signal),
    enabled: search.trim().length >= 2,
  });

  const { data: phone } = useQuery({
    queryKey: ["phone", selectedSlug],
    queryFn: ({ signal }) => getPhone(selectedSlug, signal),
    enabled: Boolean(selectedSlug),
  });

  const { data: software } = useQuery({
    queryKey: ["phone-software", selectedSlug],
    queryFn: ({ signal }) => getPhoneSoftwareSupport(selectedSlug, signal),
    enabled: Boolean(selectedSlug),
  });

  const { data: accessories } = useQuery({
    queryKey: ["phone-accessories", selectedSlug],
    queryFn: () => getAccessoryCompatibility(selectedSlug),
    enabled: Boolean(selectedSlug),
  });

  const { data: relatedNews } = useQuery({
    queryKey: ["phone-news", selectedSlug],
    queryFn: () => getNewsArticles({ phoneSlug: selectedSlug, pageSize: 4 }),
    enabled: Boolean(selectedSlug),
  });

  async function selectPhone(slug: string) {
    setSelectedSlug(slug);
    window.localStorage.setItem(GUEST_MY_PHONE_KEY, slug);
    setSearch("");
    if (session) {
      await updateUserPreferences({
        preferredBrands: [],
        preferredBudgetInr: null,
        currentPhoneSlug: slug,
        emailAlertsEnabled: false,
      }).catch(() => undefined);
    }
    showToast("Updated your current smartphone.");
  }

  return (
    <div className="container page-section">
      <div className="section-head">
        <div>
          <span className="pill" style={{ marginBottom: 8 }}>
            <Smartphone size={12} /> Follow My Smartphone
          </span>
          <h1 className="section-heading" style={{ margin: 0 }}>My Smartphone Hub</h1>
          <p className="body-copy" style={{ margin: "6px 0 0" }}>
            Track documented software support, compatible accessories, related news, and upgrade value for the phone you currently own.
          </p>
        </div>
      </div>

      <section className="surface-card" style={{ marginBottom: 20 }}>
        <label htmlFor="my-phone-search" style={{ fontWeight: 600, display: "block", marginBottom: 8 }}>
          Select or change your current smartphone
        </label>
        <input
          id="my-phone-search"
          className="input"
          placeholder="Search your phone model (e.g., Galaxy S23, Pixel 8, OnePlus 12)…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {searchResults && searchResults.items.length > 0 && (
          <div className="bento-grid" style={{ marginTop: 12 }}>
            {searchResults.items.map((item) => (
              <button
                key={item.slug}
                type="button"
                className="bento-tile"
                style={{ textAlign: "left" }}
                onClick={() => void selectPhone(item.slug)}
              >
                <strong>{item.brand} {item.model}</strong>
                <span>{item.releaseYear} · {item.summary}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      {phone ? (
        <div className="bento-grid">
          <div className="surface-card">
            <h2 style={{ marginTop: 0 }}>{phone.brand} {phone.model}</h2>
            <p style={{ color: "var(--text-secondary)" }}>{phone.summary}</p>
            <p style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
              Note: Displays documented model-level specifications and official support policies, not live physical battery health or local device telemetry.
            </p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
              <Link to={`/phones/${phone.slug}`} className="btn btn-secondary">
                Full Specs <ArrowRight size={14} />
              </Link>
              <Link to={`/upgrade-advisor?current=${encodeURIComponent(phone.slug)}`} className="btn btn-primary">
                Check Upgrade Value <ArrowRight size={14} />
              </Link>
            </div>
          </div>

          <div className="surface-card">
            <h3 style={{ marginTop: 0, display: "flex", alignItems: "center", gap: 8 }}>
              <ShieldCheck size={18} style={{ color: "var(--accent)" }} /> Software & Security Support
            </h3>
            <p style={{ margin: "6px 0" }}><strong>Launch OS:</strong> {software?.launchOs ?? "Not documented"}</p>
            <p style={{ margin: "6px 0" }}>
              <strong>Promised OS Upgrades:</strong> {software?.promisedOsUpgrades ?? "Not independently verified"}
            </p>
            <p style={{ margin: "6px 0", fontSize: 13, color: "var(--text-secondary)" }}>{software?.notes}</p>
            <Link to="/software-support" className="btn btn-ghost" style={{ paddingLeft: 0 }}>
              View Software Support Tracker <ArrowRight size={13} />
            </Link>
          </div>

          <div className="surface-card">
            <h3 style={{ marginTop: 0, display: "flex", alignItems: "center", gap: 8 }}>
              <Wrench size={18} style={{ color: "var(--brand)" }} /> Compatible Accessories ({accessories?.items.length ?? 0})
            </h3>
            <div style={{ display: "grid", gap: 8 }}>
              {(accessories?.items ?? []).slice(0, 4).map((acc) => (
                <div key={acc.slug} style={{ fontSize: 13 }}>
                  <strong>{acc.name}</strong> — <span style={{ color: "var(--text-secondary)" }}>{acc.compatibility}</span>
                </div>
              ))}
            </div>
            <Link to={`/accessories?phone=${encodeURIComponent(phone.slug)}`} className="btn btn-ghost" style={{ paddingLeft: 0, marginTop: 8 }}>
              Open Accessory Finder <ArrowRight size={13} />
            </Link>
          </div>

          <div className="surface-card">
            <h3 style={{ marginTop: 0, display: "flex", alignItems: "center", gap: 8 }}>
              <Newspaper size={18} style={{ color: "var(--brand)" }} /> Related Tech News
            </h3>
            {relatedNews && relatedNews.items.length > 0 ? (
              <div style={{ display: "grid", gap: 8 }}>
                {relatedNews.items.map((article) => (
                  <a key={article.id} href={article.canonicalUrl} target="_blank" rel="noreferrer" style={{ fontSize: 13.5, color: "var(--brand)" }}>
                    {article.title} ({article.sourceName})
                  </a>
                ))}
              </div>
            ) : (
              <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)" }}>
                No approved publisher articles linked to this model yet.
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="surface-card" style={{ textAlign: "center", padding: 36 }}>
          <p style={{ margin: 0, color: "var(--text-secondary)" }}>
            Search and select your smartphone above to personalize software tracking, accessory compatibility, and upgrade analysis.
          </p>
        </div>
      )}
    </div>
  );
}
