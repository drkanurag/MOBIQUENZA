import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Bookmark, ExternalLink, Newspaper, Search, ShieldCheck } from "lucide-react";
import type { NewsArticle } from "@mobiquenza/contracts";
import {
  getNewsArticles,
  getNewsCategories,
  getNewsSources,
  getSavedNewsSlugs,
  toggleSavedNews,
} from "../api.js";
import { useAppState } from "../context/AppStateContext.js";
import { AnimatedTabs } from "../components/motion/MotionPrimitives.js";
import { getGuestNewsBookmarks, toggleGuestNewsBookmark } from "../utils/guestNews.js";

export function NewsPage() {
  const { category: routeCategory } = useParams<{ category?: string }>();
  const { session, showToast } = useAppState();
  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [categories, setCategories] = useState<Array<{ id: string; label: string; count: number }>>([]);
  const [sources, setSources] = useState<
    Array<{ id: number; name: string; websiteUrl: string; providerType: string; rightsApproved: boolean; enabled: boolean }>
  >([]);
  const [activeCategory, setActiveCategory] = useState(routeCategory ?? "all");
  const [q, setQ] = useState("");
  const [savedSlugs, setSavedSlugs] = useState<string[]>(() => getGuestNewsBookmarks());
  const [nextCursor, setNextCursor] = useState<{ publishedAt: string; id: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    if (routeCategory) setActiveCategory(routeCategory);
  }, [routeCategory]);

  useEffect(() => {
    document.title = "MOBIQUENZA Pulse — Tech & Smartphone News";
    Promise.all([getNewsCategories(), getNewsSources()])
      .then(([cats, srcs]) => {
        setCategories(cats.items);
        setSources(srcs.items);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    setLoading(true);
    getNewsArticles({
      category: activeCategory === "all" ? undefined : activeCategory,
      q: q.trim() || undefined,
      pageSize: 12,
    })
      .then((res) => {
        setArticles(res.items);
        setNextCursor(res.nextCursor ?? null);
      })
      .catch(() => {
        setArticles([]);
        setNextCursor(null);
      })
      .finally(() => setLoading(false));
  }, [activeCategory, q]);

  useEffect(() => {
    if (!session) {
      setSavedSlugs(getGuestNewsBookmarks());
      return;
    }
    getSavedNewsSlugs().then((r) => setSavedSlugs(r.items)).catch(() => undefined);
  }, [session]);

  async function handleSave(slug: string) {
    if (!session) {
      const updated = toggleGuestNewsBookmark(slug);
      setSavedSlugs(updated);
      showToast(updated.includes(slug) ? "Saved locally in your browser" : "Removed from local bookmarks");
      return;
    }
    const save = !savedSlugs.includes(slug);
    await toggleSavedNews(slug, save);
    setSavedSlugs((curr) => (save ? [...curr, slug] : curr.filter((s) => s !== slug)));
    showToast(save ? "Article saved to your reading list" : "Removed from reading list");
  }

  async function loadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await getNewsArticles({
        category: activeCategory === "all" ? undefined : activeCategory,
        q: q.trim() || undefined,
        cursorPublishedAt: nextCursor.publishedAt,
        cursorId: nextCursor.id,
        pageSize: 12,
      });
      setArticles((curr) => {
        const seen = new Set(curr.map((a) => a.id));
        return [...curr, ...res.items.filter((a) => !seen.has(a.id))];
      });
      setNextCursor(res.nextCursor ?? null);
    } finally {
      setLoadingMore(false);
    }
  }

  const approvedCount = sources.filter((s) => s.rightsApproved && s.enabled).length;
  const featured = articles[0];
  const rest = articles.slice(1);

  return (
    <div className="container page-section">
      <div className="section-head" style={{ marginBottom: 18 }}>
        <div>
          <span className="pill" style={{ marginBottom: 8 }}>
            <Newspaper size={12} /> MOBIQUENZA Pulse
          </span>
          <h1 className="section-heading" style={{ margin: 0 }}>The world of technology, updated.</h1>
          <p className="body-copy" style={{ margin: "6px 0 0" }}>
            Rights-verified smartphone, silicon, AI, and Indian telecom coverage linked directly to our hardware catalogue.
          </p>
        </div>
        <div style={{ position: "relative", minWidth: 260 }}>
          <Search size={15} style={{ position: "absolute", left: 12, top: 13, color: "var(--text-secondary)" }} />
          <input
            className="input"
            style={{ paddingLeft: 36 }}
            placeholder="Search headlines or chipsets…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search technology news"
          />
        </div>
      </div>

      <div style={{ marginBottom: 20 }}>
        <AnimatedTabs
          groupId="news-categories"
          active={activeCategory}
          onChange={setActiveCategory}
          items={[
            { id: "all", label: "All Stories" },
            ...categories.slice(0, 9).map((c) => ({ id: c.id, label: c.count > 0 ? `${c.label} (${c.count})` : c.label })),
          ]}
        />
      </div>

      {loading ? (
        <div className="phone-grid">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="skeleton" style={{ height: 220 }} />
          ))}
        </div>
      ) : articles.length > 0 && featured ? (
        <>
          <div className="editorial-grid" style={{ marginBottom: 24 }}>
            {featured.imageUrl ? (
              <article className="editorial-feature">
                <img src={featured.imageUrl} alt={featured.title} className="editorial-feature-image" referrerPolicy="no-referrer" />
                <div className="editorial-feature-overlay" />
                <div className="editorial-feature-content">
                  <span className="pill" style={{ alignSelf: "flex-start", marginBottom: 10 }}>{featured.sourceName}</span>
                  <h2 style={{ margin: "0 0 8px", fontSize: "clamp(22px, 2.5vw, 30px)" }}>
                    <a href={featured.canonicalUrl} target="_blank" rel="noreferrer">{featured.title}</a>
                  </h2>
                  {featured.excerpt && <p style={{ margin: "0 0 12px", opacity: 0.9 }}>{featured.excerpt}</p>}
                  <a href={featured.canonicalUrl} target="_blank" rel="noreferrer" className="btn btn-primary" style={{ alignSelf: "flex-start" }}>
                    Read at {featured.sourceName} <ExternalLink size={13} />
                  </a>
                </div>
              </article>
            ) : (
              <article className="surface-card" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 12 }}>
                <div>
                  <span className="pill" style={{ marginBottom: 10 }}>{featured.sourceName}</span>
                  <h2 style={{ margin: "0 0 8px", fontSize: 24 }}>
                    <a href={featured.canonicalUrl} target="_blank" rel="noreferrer">{featured.title}</a>
                  </h2>
                  {featured.excerpt && <p className="body-copy">{featured.excerpt}</p>}
                </div>
                <a href={featured.canonicalUrl} target="_blank" rel="noreferrer" className="btn btn-primary" style={{ alignSelf: "flex-start" }}>
                  Read at {featured.sourceName} <ExternalLink size={13} />
                </a>
              </article>
            )}

            <div className="surface-card" style={{ display: "grid", gap: 12, alignContent: "start" }}>
              <h3 style={{ margin: 0 }}>Latest Headlines</h3>
              {rest.slice(0, 4).map((item) => (
                <div key={item.id} style={{ borderBottom: "1px solid var(--border)", paddingBottom: 10 }}>
                  <div style={{ fontSize: 11.5, color: "var(--text-secondary)", marginBottom: 4 }}>
                    {item.sourceName} · {item.publishedAt ? new Date(item.publishedAt).toLocaleDateString("en-IN") : "Date unverified"}
                  </div>
                  <a href={item.canonicalUrl} target="_blank" rel="noreferrer" style={{ fontWeight: 650, fontSize: 14 }}>
                    {item.title}
                  </a>
                </div>
              ))}
            </div>
          </div>

          <div className="home-bento">
            {rest.slice(4).map((article) => (
              <article
                key={article.id}
                className="surface-card bento-small"
                style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 12 }}
              >
                <div>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
                    <span className="pill">{article.sourceName}</span>
                    <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                      {article.publishedAt ? new Date(article.publishedAt).toLocaleDateString("en-IN", { dateStyle: "medium" }) : "Date unverified"}
                    </span>
                  </div>
                  <h2 style={{ margin: "0 0 8px", fontSize: 17, lineHeight: 1.3 }}>
                    <a href={article.canonicalUrl} target="_blank" rel="noreferrer">{article.title}</a>
                  </h2>
                  {article.excerpt && <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 14 }}>{article.excerpt}</p>}
                  {article.relatedPhoneSlugs.length > 0 && (
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                      {article.relatedPhoneSlugs.slice(0, 2).map((slug) => (
                        <Link key={slug} to={`/phones/${slug}`} className="pill" style={{ color: "var(--brand)" }}>
                          {slug}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ padding: "6px 10px" }}
                    onClick={() => void handleSave(article.slug)}
                    aria-label="Bookmark article"
                  >
                    <Bookmark size={14} fill={savedSlugs.includes(article.slug) ? "currentColor" : "none"} />
                  </button>
                  <a href={article.canonicalUrl} target="_blank" rel="noreferrer" className="btn btn-secondary" style={{ fontSize: 12.5 }}>
                    Read at {article.sourceName} <ExternalLink size={12} />
                  </a>
                </div>
              </article>
            ))}
          </div>

          {nextCursor && (
            <div style={{ textAlign: "center", marginTop: 24 }}>
              <button type="button" className="btn btn-secondary" onClick={() => void loadMore()} disabled={loadingMore}>
                {loadingMore ? "Loading…" : "Load more stories"}
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="surface-card" style={{ padding: 28 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
            <ShieldCheck size={20} style={{ color: "var(--accent)" }} />
            <h2 style={{ margin: 0, fontSize: 19 }}>Publisher Rights Registry Active ({approvedCount} active feed(s))</h2>
          </div>
          <p className="body-copy" style={{ marginTop: 0 }}>
            MOBIQUENZA Pulse never scrapes or republishes third-party articles without verified publisher terms. Candidate feeds are staged in the editorial registry below and activate automatically once `rights_approved` and `enabled` are confirmed by an administrator.
          </p>
          <div className="bento-grid" style={{ marginTop: 16 }}>
            {sources.map((src) => (
              <a key={src.id} href={src.websiteUrl} target="_blank" rel="noreferrer" className="bento-tile">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <strong>{src.name}</strong>
                  <ExternalLink size={13} />
                </div>
                <span style={{ fontSize: 12 }}>
                  {src.rightsApproved && src.enabled ? "Approved & Active" : "Awaiting Publisher Approval"} · {src.providerType}
                </span>
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
