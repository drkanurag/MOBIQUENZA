import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  Battery,
  Camera,
  ChevronRight,
  Gamepad2,
  Newspaper,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Wifi,
} from "lucide-react";
import type { NewsArticle, Phone } from "@mobiquenza/contracts";
import { getNewsArticles, getPhones } from "../api.js";
import { useAppState } from "../context/AppStateContext.js";
import { PhoneCard, PhoneCardSkeleton } from "../components/phones/PhoneCard.js";
import { formatPriceInr, t } from "../utils/format.js";

export function HomePage() {
  const { lang, statistics, brands, recentlyViewed, setCommandOpen } = useAppState();
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();
  const [heroQuery, setHeroQuery] = useState("");
  const [latestPhones, setLatestPhones] = useState<Phone[]>([]);
  const [latestNews, setLatestNews] = useState<NewsArticle[]>([]);
  const [loadingLatest, setLoadingLatest] = useState(true);

  useEffect(() => {
    let active = true;
    getPhones({ page: 1, pageSize: 8, sort: "newest", hasPhoto: true })
      .then((res) => {
        if (active) setLatestPhones(res.items);
      })
      .finally(() => {
        if (active) setLoadingLatest(false);
      });
    getNewsArticles({ pageSize: 5 })
      .then((res) => {
        if (active) setLatestNews(res.items);
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  const featured = latestPhones[0] ?? null;

  function submitHeroSearch(e: React.FormEvent) {
    e.preventDefault();
    if (heroQuery.trim()) navigate(`/phones?q=${encodeURIComponent(heroQuery.trim())}`);
    else setCommandOpen(true);
  }

  return (
    <div>
      {/* Hero */}
      <section className="hero-section">
        <div className="container">
          <div className="hero-card">
            <motion.div
              initial={reduceMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reduceMotion ? 0 : 0.32 }}
            >
              <span className="eyebrow">
                <ShieldCheck size={13} /> INDIA SMARTPHONE &amp; ACCESSORY PLATFORM
              </span>
              <h1 className="hero-title">{t(lang, "heroTitle")}</h1>
              <p className="hero-subtitle">{t(lang, "heroSubtitle")}</p>

              <form className="hero-search" onSubmit={submitHeroSearch}>
                <Search size={18} style={{ alignSelf: "center", color: "var(--text-secondary)" }} />
                <input
                  value={heroQuery}
                  onChange={(e) => setHeroQuery(e.target.value)}
                  placeholder={t(lang, "searchPlaceholder")}
                  aria-label="Search smartphones"
                />
                <button type="submit" className="btn btn-primary" style={{ borderRadius: 10 }}>
                  Search
                </button>
              </form>

              <div className="hero-ctas">
                <Link to="/find-my-phone" className="btn btn-primary">
                  <Sparkles size={15} /> {t(lang, "findPerfectCta")}
                </Link>
                <Link to="/phones" className="btn btn-secondary">
                  {t(lang, "browseCatalogCta")} <ArrowRight size={15} />
                </Link>
              </div>

              <div className="hero-stats">
                <div className="stat-item">
                  <strong className="tabular">{statistics ? statistics.totalPhones.toLocaleString() : "—"}</strong>
                  <span>Catalogued models</span>
                </div>
                <div className="stat-item">
                  <strong className="tabular">{statistics ? statistics.totalBrands : "—"}</strong>
                  <span>Smartphone brands</span>
                </div>
                <div className="stat-item">
                  <strong className="tabular">{statistics ? statistics.specificationCount.toLocaleString() : "—"}</strong>
                  <span>Sourced spec rows</span>
                </div>
                <div className="stat-item">
                  <strong className="tabular">{statistics ? statistics.phones5gSupported.toLocaleString() : "—"}</strong>
                  <span>Models listed with 5G support</span>
                </div>
              </div>
            </motion.div>

            <div className="hero-showcase">
              {featured ? (
                <Link to={`/phones/${featured.slug}`} className="floating-device">
                  {featured.photoUrl && (
                    <img src={featured.photoUrl} alt={`${featured.brand} ${featured.model}`} referrerPolicy="no-referrer" />
                  )}
                  <div style={{ minWidth: 0 }}>
                    <span className="pill pill-5g" style={{ marginBottom: 6 }}>Latest Launch · {featured.releaseYear}</span>
                    <div style={{ fontWeight: 700, fontSize: 17 }}>{featured.brand} {featured.model}</div>
                    <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 4 }}>{featured.summary}</div>
                    <div className="tabular" style={{ marginTop: 8, fontWeight: 700, color: "var(--primary)" }}>
                      {featured.priceInr !== null ? formatPriceInr(featured.priceInr) : featured.priceInformation}
                    </div>
                  </div>
                </Link>
              ) : (
                <div className="skeleton" style={{ height: 140 }} />
              )}

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <Link to="/compare" className="bento-tile">
                  <strong>Compare up to 4 phones</strong>
                  <span>Side-by-side normalized specs &amp; prices</span>
                </Link>
                <Link to="/upgrade-advisor" className="bento-tile">
                  <strong>Upgrade Advisor</strong>
                  <span>Check if upgrading is actually worth it</span>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Shop by Budget */}
      <section className="page-section">
        <div className="container">
          <div className="section-head">
            <div>
              <h2>Shop by budget</h2>
              <p>Filter catalogued phones by INR price brackets (always confirm live seller pricing).</p>
            </div>
          </div>
          <div className="bento-grid">
            {[
              { label: "Under ₹15,000", sub: "Everyday & budget 5G picks", to: "/phones?priceMax=14999" },
              { label: "₹15,000 – ₹30,000", sub: "Midrange value & AMOLED", to: "/phones?priceMin=15000&priceMax=29999" },
              { label: "₹30,000 – ₹50,000", sub: "Flagship killers & cameras", to: "/phones?priceMin=30000&priceMax=49999" },
              { label: "₹50,000+", sub: "Premium flagships & foldables", to: "/phones?priceMin=50000" },
            ].map((b) => (
              <Link key={b.label} to={b.to} className="bento-tile">
                <strong>{b.label}</strong>
                <span>{b.sub}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Latest Smartphone Launches */}
      <section className="page-section">
        <div className="container">
          <div className="section-head">
            <div>
              <h2>Latest smartphone launches</h2>
              <p>Recently revealed India-catalogued smartphones from 2022 onwards.</p>
            </div>
            <Link to="/phones?sort=newest" className="btn btn-secondary">
              View all <ChevronRight size={15} />
            </Link>
          </div>
          <div className="phone-grid">
            {loadingLatest
              ? Array.from({ length: 4 }).map((_, i) => <PhoneCardSkeleton key={i} />)
              : latestPhones.map((phone) => <PhoneCard key={phone.slug} phone={phone} />)}
          </div>
        </div>
      </section>

      {/* Find Phones by Purpose */}
      <section className="page-section">
        <div className="container">
          <div className="section-head">
            <div>
              <h2>Find phones by purpose</h2>
              <p>Jump straight into curated capability filters or launch the weighted finder.</p>
            </div>
          </div>
          <div className="bento-grid">
            <Link to="/phones?ramMin=8&refreshRateMin=120" className="bento-tile">
              <Gamepad2 size={20} style={{ color: "var(--primary)" }} />
              <strong>Gaming &amp; 120Hz+</strong>
              <span>8GB+ RAM &amp; high-refresh displays</span>
            </Link>
            <Link to="/find-my-phone?usage=camera" className="bento-tile">
              <Camera size={20} style={{ color: "var(--primary)" }} />
              <strong>Camera Focused</strong>
              <span>Weighted recommendation for photography</span>
            </Link>
            <Link to="/phones?batteryMin=6000" className="bento-tile">
              <Battery size={20} style={{ color: "var(--accent)" }} />
              <strong>6,000+ mAh Battery</strong>
              <span>High-capacity endurance smartphones</span>
            </Link>
            <Link to="/phones?network5g=true&compact=true" className="bento-tile">
              <Wifi size={20} style={{ color: "var(--accent)" }} />
              <strong>Compact 5G Phones</strong>
              <span>6.35-inch or smaller listed with 5G support</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Shop by Brand */}
      {brands.length > 0 && (
        <section className="page-section">
          <div className="container">
            <div className="section-head">
              <div>
                <h2>Shop by brand</h2>
                <p>Explore smartphones across {brands.length} covered brands.</p>
              </div>
              <Link to="/brands" className="btn btn-secondary">All brands</Link>
            </div>
            <div className="chip-row">
              {brands.slice(0, 18).map((b) => (
                <Link key={b} to={`/phones?brand=${encodeURIComponent(b)}`} className="chip">
                  <Smartphone size={13} /> {b}
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* What's happening in tech */}
      <section className="page-section">
        <div className="container">
          <div className="section-head">
            <div>
              <h2>What&apos;s happening in tech</h2>
              <p>Rights-approved smartphone, chipset, and Indian telecom coverage from MOBIQUENZA Pulse.</p>
            </div>
            <Link to="/news" className="btn btn-secondary">
              View All News <ChevronRight size={15} />
            </Link>
          </div>
          {latestNews.length > 0 ? (
            <div className="bento-grid">
              {latestNews.map((article) => (
                <a key={article.id} href={article.canonicalUrl} target="_blank" rel="noreferrer" className="bento-tile">
                  <span style={{ fontSize: 11.5, color: "var(--brand)", fontWeight: 700 }}>{article.sourceName}</span>
                  <strong>{article.title}</strong>
                  <span>{article.publishedAt ? new Date(article.publishedAt).toLocaleDateString("en-IN") : "Date unverified"}</span>
                </a>
              ))}
            </div>
          ) : (
            <div className="surface-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <Newspaper size={20} style={{ color: "var(--brand)" }} />
                <span>Approved publisher feeds are staged in MOBIQUENZA Pulse and activate once publisher terms are verified.</span>
              </div>
              <Link to="/news" className="btn btn-ghost">Explore Pulse Registry <ArrowRight size={14} /></Link>
            </div>
          )}
        </div>
      </section>

      {/* Recently Viewed */}
      {recentlyViewed.length > 0 && (
        <section className="page-section">
          <div className="container">
            <div className="section-head">
              <div>
                <h2>Recently viewed</h2>
                <p>Pick up your smartphone research where you left off.</p>
              </div>
            </div>
            <div className="bento-grid">
              {recentlyViewed.slice(0, 4).map((item) => (
                <Link key={item.slug} to={`/phones/${item.slug}`} className="bento-tile" style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  {(item.rearPhotoUrl || item.photoUrl) && (
                    <img
                      src={item.rearPhotoUrl || item.photoUrl || ""}
                      alt=""
                      referrerPolicy="no-referrer"
                      style={{ width: 42, height: 52, objectFit: "contain", background: "#fff", borderRadius: 6, padding: 3 }}
                    />
                  )}
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {item.brand} {item.model}
                    </strong>
                    <span className="tabular">
                      {item.priceInr !== null ? formatPriceInr(item.priceInr) : item.priceInformation || item.releaseYear}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
