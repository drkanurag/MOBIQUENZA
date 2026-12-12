import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertTriangle,
  Bell,
  ChevronRight,
  ExternalLink,
  GitCompare,
  Heart,
  ShieldCheck,
  Star,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  AccessoryCompatibilityItem,
  Phone,
  PhoneDetail,
  PhoneReview,
  PriceHistoryPoint,
  RetailerLink,
  RetailerOffer,
} from "@mobiquenza/contracts";
import {
  createPriceAlert,
  getAccessoryCompatibility,
  getPhone,
  getPhoneOffers,
  getPhoneReviews,
  getPriceHistory,
  getRetailerLinks,
  getSimilarPhones,
  submitCorrectionReport,
  submitPhoneReview,
} from "../api.js";
import { useAppState } from "../context/AppStateContext.js";
import { PhoneCard } from "../components/phones/PhoneCard.js";
import { AnimatePresence, motion } from "motion/react";
import { AnimatedTabs } from "../components/motion/MotionPrimitives.js";
import {
  formatPriceInr,
  formatRevealDate,
  formatSpecLabel,
  lifecycleLabel,
  phoneDisplayPrice,
  priceTypeLabel,
  retailAvailabilityLabel,
} from "../utils/format.js";

type DetailTab = "overview" | "specifications" | "prices" | "reviews" | "accessories" | "alternatives";

export function PhoneDetailPage() {
  const { slug = "" } = useParams();
  const { favorites, toggleFavorite, compareItems, toggleCompare, recordRecentlyViewed, session, setAuthOpen, showToast } =
    useAppState();

  const [phone, setPhone] = useState<PhoneDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<DetailTab>("overview");
  const [simpleView, setSimpleView] = useState(false);
  const [photoMode, setPhotoMode] = useState<"rear" | "product">("product");

  const [retailerLinks, setRetailerLinks] = useState<RetailerLink[]>([]);
  const [offers, setOffers] = useState<RetailerOffer[]>([]);
  const [history, setHistory] = useState<PriceHistoryPoint[]>([]);
  const [historySummary, setHistorySummary] = useState<{ lowest: number; highest: number; average: number; latest: number } | null>(null);
  const [historyDays, setHistoryDays] = useState(90);
  const [accessories, setAccessories] = useState<AccessoryCompatibilityItem[]>([]);
  const [similar, setSimilar] = useState<Phone[]>([]);
  const [reviews, setReviews] = useState<PhoneReview[]>([]);

  const [alertPrice, setAlertPrice] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const [reportField, setReportField] = useState("price_inr");
  const [reportIssue, setReportIssue] = useState("");
  const [reviewTitle, setReviewTitle] = useState("");
  const [reviewBody, setReviewBody] = useState("");
  const [reviewRating, setReviewRating] = useState(5);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    getPhone(slug, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setPhone(data);
        setPhotoMode(data.rearPhotoUrl ? "rear" : "product");
        recordRecentlyViewed({
          slug: data.slug,
          brand: data.brand,
          model: data.model,
          color: data.color,
          photoUrl: data.photoUrl,
          rearPhotoUrl: data.rearPhotoUrl,
          priceInr: data.priceInr,
          priceInformation: data.priceInformation,
          releaseYear: data.releaseYear,
        });
        document.title = `${data.brand} ${data.model} — Specs & Price | MOBIQUENZA`;
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Phone not found");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [slug]);

  useEffect(() => {
    if (!phone) return;
    const controller = new AbortController();
    getRetailerLinks(`${phone.brand} ${phone.model}`).then(setRetailerLinks).catch(() => undefined);
    getPhoneOffers(phone.slug, controller.signal).then((r) => setOffers(r.items)).catch(() => undefined);
    getAccessoryCompatibility(phone.slug).then((r) => setAccessories(r.items)).catch(() => undefined);
    getSimilarPhones(phone.slug, controller.signal).then((r) => setSimilar(r.items)).catch(() => undefined);
    getPhoneReviews(phone.slug).then((r) => setReviews(r.items)).catch(() => undefined);
  }, [phone?.slug]);

  useEffect(() => {
    if (!phone) return;
    getPriceHistory(phone.slug, historyDays)
      .then((r) => {
        setHistory(r.items);
        setHistorySummary(r.summary);
      })
      .catch(() => undefined);
  }, [phone?.slug, historyDays]);

  if (loading) {
    return (
      <div className="container page-section">
        <div className="skeleton" style={{ height: 420 }} />
      </div>
    );
  }

  if (error || !phone) {
    return (
      <div className="container page-section">
        <div className="surface-card" style={{ textAlign: "center", padding: 48 }}>
          <h2>Smartphone not found</h2>
          <p style={{ color: "var(--text-secondary)" }}>{error || "This model slug does not exist."}</p>
          <Link to="/phones" className="btn btn-primary">Back to catalog</Link>
        </div>
      </div>
    );
  }

  const isSaved = favorites.includes(phone.slug);
  const isCompared = compareItems.some((c) => c.slug === phone.slug);
  const activeImg = photoMode === "rear" ? phone.rearPhotoUrl ?? phone.photoUrl : phone.photoUrl ?? phone.rearPhotoUrl;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: `${phone.brand} ${phone.model}`,
    brand: { "@type": "Brand", name: phone.brand },
    description: phone.summary,
    image: phone.photoUrl || undefined,
    url: window.location.href,
  };

  async function handleAlertSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!session) {
      setAuthOpen(true);
      return;
    }
    const target = Number(alertPrice);
    if (!Number.isInteger(target) || target < 1000) {
      showToast("Enter a valid target price in INR (>= 1000).");
      return;
    }
    await createPriceAlert(phone!.slug, target);
    setAlertPrice("");
    showToast(`Price alert set for ${formatPriceInr(target)}`);
  }

  async function handleReviewSubmit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await submitPhoneReview(phone!.slug, {
        authorLabel: session?.user.email.split("@")[0] ?? "Community Reader",
        overall: reviewRating,
        camera: reviewRating,
        battery: reviewRating,
        performance: reviewRating,
        display: reviewRating,
        software: reviewRating,
        value: reviewRating,
        title: reviewTitle,
        body: reviewBody,
      });
      setReviewTitle("");
      setReviewBody("");
      const updated = await getPhoneReviews(phone!.slug);
      setReviews(updated.items);
      showToast("Review published.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not submit review");
    }
  }

  async function handleReportSubmit(e: React.FormEvent) {
    e.preventDefault();
    await submitCorrectionReport(phone!.slug, { fieldName: reportField, reportedIssue: reportIssue });
    setReportIssue("");
    setReportOpen(false);
    showToast("Correction report submitted for review.");
  }

  return (
    <div className="container page-section">
      <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>

      <nav className="breadcrumbs" aria-label="Breadcrumb">
        <Link to="/">Home</Link> <ChevronRight size={14} />
        <Link to="/phones">Smartphones</Link> <ChevronRight size={14} />
        <Link to={`/phones?brand=${encodeURIComponent(phone.brand)}`}>{phone.brand}</Link> <ChevronRight size={14} />
        <span>{phone.model}</span>
      </nav>

      <section className="product-hero">
        <div className="product-gallery">
          <AnimatePresence initial={false} mode="wait">
            {activeImg ? (
              <motion.img
                key={`${phone.slug}-${photoMode}`}
                layoutId={`product-image-${phone.slug}`}
                src={activeImg}
                alt={`${phone.brand} ${phone.model}`}
                referrerPolicy="no-referrer"
                initial={{ opacity: 0, scale: 0.985 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.99 }}
                transition={{ duration: 0.18 }}
              />
            ) : (
              <div style={{ color: "var(--text-secondary)" }}>No product photograph available</div>
            )}
          </AnimatePresence>
          {phone.rearPhotoUrl && phone.photoUrl && (
            <div className="segmented">
              <button type="button" className={photoMode === "rear" ? "is-active" : ""} onClick={() => setPhotoMode("rear")}>
                Rear view
              </button>
              <button type="button" className={photoMode === "product" ? "is-active" : ""} onClick={() => setPhotoMode("product")}>
                Product view
              </button>
            </div>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <span className="pill">{formatRevealDate(phone.launchDate, phone.releaseYear)}</span>
            <span className="pill pill-verified">
              <ShieldCheck size={12} /> {lifecycleLabel(phone.lifecycleStatus)}
            </span>
            <span className="pill">{retailAvailabilityLabel(phone.retailAvailability)}</span>
            {phone.normalized?.network5gStatus === "supported" && <span className="pill pill-5g">5G Supported</span>}
          </div>

          <h1 style={{ margin: 0, fontSize: "clamp(26px, 3vw, 38px)", fontFamily: "var(--font-display)" }}>
            {phone.brand} {phone.model}
          </h1>
          <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 15 }}>{phone.summary}</p>

          <div className="surface-card" style={{ padding: 16, background: "var(--surface-soft)" }}>
            <div style={{ fontSize: 12, color: "var(--text-secondary)", fontWeight: 600 }}>
              {priceTypeLabel(phone.priceType, phone.priceInr)}
            </div>
            <div className="tabular" style={{ fontSize: 26, fontWeight: 700, color: "var(--primary)", marginTop: 4 }}>
              {phoneDisplayPrice(phone)}
            </div>
            <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 4 }}>
              Source: {phone.sourceName} {phone.checkedAsOf ? `· Checked ${phone.checkedAsOf}` : ""}
            </div>
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button type="button" className={`btn ${isSaved ? "btn-primary" : "btn-secondary"}`} onClick={() => void toggleFavorite(phone.slug)}>
              <Heart size={15} fill={isSaved ? "currentColor" : "none"} /> {isSaved ? "Saved" : "Save phone"}
            </button>
            <button type="button" className={`btn ${isCompared ? "btn-primary" : "btn-secondary"}`} onClick={() => toggleCompare(phone)}>
              <GitCompare size={15} /> {isCompared ? "In comparison" : "Compare"}
            </button>
            <Link to={`/upgrade-advisor?targetSlug=${encodeURIComponent(phone.slug)}`} className="btn btn-secondary">
              Check as upgrade
            </Link>
            <button type="button" className="btn btn-ghost" onClick={() => setReportOpen((o) => !o)}>
              <AlertTriangle size={15} /> Report error
            </button>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {retailerLinks.map((link) => (
              <a key={link.retailer} href={link.url} target="_blank" rel="noreferrer" className="btn btn-secondary" style={{ fontSize: 12.5 }}>
                {link.label} <ExternalLink size={13} />
              </a>
            ))}
            {phone.manufacturerUrl && (
              <a href={phone.manufacturerUrl} target="_blank" rel="noreferrer" className="btn btn-ghost" style={{ fontSize: 12.5 }}>
                Brand page <ExternalLink size={13} />
              </a>
            )}
          </div>
        </div>
      </section>

      {reportOpen && (
        <form onSubmit={(e) => void handleReportSubmit(e)} className="surface-card" style={{ marginTop: 18, display: "grid", gap: 12 }}>
          <h3 style={{ margin: 0 }}>Report incorrect information</h3>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: 12 }}>
            <input className="input" value={reportField} onChange={(e) => setReportField(e.target.value)} placeholder="Field (e.g. price_inr, chipset)" required />
            <input className="input" value={reportIssue} onChange={(e) => setReportIssue(e.target.value)} placeholder="Describe the issue and source…" required />
          </div>
          <div>
            <button type="submit" className="btn btn-primary">Submit report</button>
          </div>
        </form>
      )}

      {/* Sticky Product Tabs */}
      <div className="tabs-bar" style={{ padding: "8px 0" }}>
        <AnimatedTabs
          groupId={`phone-detail-${phone.slug}`}
          active={tab}
          onChange={setTab}
          items={[
            { id: "overview", label: "Overview" },
            { id: "specifications", label: `Specifications (${phone.detailedSpecifications.length})` },
            { id: "prices", label: "Prices & History" },
            { id: "reviews", label: `Reviews (${reviews.length})` },
            { id: "accessories", label: `Accessories (${accessories.length})` },
            { id: "alternatives", label: "Similar Phones" },
          ]}
        />
      </div>

      {tab === "overview" && (
        <div style={{ display: "grid", gap: 18 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h2 style={{ margin: 0 }}>Key Hardware Overview</h2>
            <div className="segmented">
              <button type="button" className={!simpleView ? "is-active" : ""} onClick={() => setSimpleView(false)}>Technical View</button>
              <button type="button" className={simpleView ? "is-active" : ""} onClick={() => setSimpleView(true)}>Simple View</button>
            </div>
          </div>
          <div className="bento-grid">
            <div className="bento-tile">
              <strong>Processor &amp; Memory</strong>
              <span>{simpleView ? `Runs on ${phone.attributes.chipset || "documented SoC"} with up to ${phone.normalized?.ramMaxGb ?? "?"} GB RAM for multitasking.` : `${phone.attributes.chipset || "—"} · ${phone.attributes.ram || "—"}`}</span>
            </div>
            <div className="bento-tile">
              <strong>Display</strong>
              <span>{simpleView ? `${phone.normalized?.displayInches ? `${phone.normalized.displayInches}-inch screen` : "Screen"} with ${phone.normalized?.refreshRateHz ? `${phone.normalized.refreshRateHz}Hz smooth scrolling` : "standard refresh"}.` : `${phone.specs.display || "—"}`}</span>
            </div>
            <div className="bento-tile">
              <strong>Cameras</strong>
              <span>{phone.specs.rearCamera || phone.attributes.rear_cameras || "Camera specs unlisted"}</span>
            </div>
            <div className="bento-tile">
              <strong>Battery &amp; 5G</strong>
              <span>{phone.normalized?.batteryMah ? `${phone.normalized.batteryMah} mAh` : "—"} · 5G: {phone.normalized?.network5gStatus ?? "unknown"}</span>
            </div>
          </div>
        </div>
      )}

      {tab === "specifications" && (
        <div className="surface-card">
          <h2 style={{ marginTop: 0 }}>All Specifications</h2>
          <table className="spec-table">
            <tbody>
              {Object.entries(phone.attributes)
                .filter(([k]) => !k.includes("photo") && k !== "source_fields_count")
                .map(([k, v]) => (
                  <tr key={k}>
                    <th>{formatSpecLabel(k)}</th>
                    <td>{v}</td>
                  </tr>
                ))}
              {phone.detailedSpecifications.map((s, idx) => (
                <tr key={`${s.label}-${idx}`}>
                  <th>{s.label === "-" ? "Other" : formatSpecLabel(s.label)}</th>
                  <td>{s.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "prices" && (
        <div style={{ display: "grid", gap: 20 }}>
          <div className="surface-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
              <div>
                <h2 style={{ margin: 0 }}>Price History &amp; Alerts</h2>
                <p style={{ margin: "4px 0 0", color: "var(--text-secondary)", fontSize: 13 }}>
                  Only verified price observations are plotted — no simulated history.
                </p>
              </div>
              <div className="segmented">
                {[7, 30, 90, 180].map((d) => (
                  <button key={d} type="button" className={historyDays === d ? "is-active" : ""} onClick={() => setHistoryDays(d)}>
                    {d}D
                  </button>
                ))}
              </div>
            </div>

            {history.length > 0 ? (
              <div style={{ height: 260, marginTop: 18 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={history}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="recordedAt" tickFormatter={(v) => String(v).slice(0, 10)} stroke="var(--text-secondary)" fontSize={11} />
                    <YAxis stroke="var(--text-secondary)" fontSize={11} />
                    <Tooltip />
                    <Line type="monotone" dataKey="priceInr" stroke="var(--primary)" strokeWidth={2} dot />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div style={{ padding: 24, marginTop: 14, borderRadius: 12, background: "var(--surface-soft)", color: "var(--text-secondary)", fontSize: 13.5 }}>
                No live retailer price history points have been recorded yet for this model. Reference source price:{" "}
                <strong>{phoneDisplayPrice(phone)}</strong> ({priceTypeLabel(phone.priceType, phone.priceInr)}).
              </div>
            )}

            {historySummary && (
              <div className="bento-grid" style={{ marginTop: 16 }}>
                <div className="bento-tile"><strong>Lowest</strong><span className="tabular">{formatPriceInr(historySummary.lowest)}</span></div>
                <div className="bento-tile"><strong>Highest</strong><span className="tabular">{formatPriceInr(historySummary.highest)}</span></div>
                <div className="bento-tile"><strong>Average</strong><span className="tabular">{formatPriceInr(historySummary.average)}</span></div>
                <div className="bento-tile"><strong>Latest</strong><span className="tabular">{formatPriceInr(historySummary.latest)}</span></div>
              </div>
            )}

            <form onSubmit={(e) => void handleAlertSubmit(e)} style={{ display: "flex", gap: 10, marginTop: 20, flexWrap: "wrap", alignItems: "center" }}>
              <Bell size={16} style={{ color: "var(--primary)" }} />
              <input
                type="number"
                className="input"
                style={{ width: 220 }}
                value={alertPrice}
                onChange={(e) => setAlertPrice(e.target.value)}
                placeholder="Target price in ₹ (e.g. 24999)"
              />
              <button type="submit" className="btn btn-primary">Set price drop alert</button>
            </form>
          </div>

          <div className="surface-card">
            <h3 style={{ marginTop: 0 }}>Retailer Offers &amp; Search Links</h3>
            {offers.length > 0 ? (
              <div style={{ display: "grid", gap: 10 }}>
                {offers.map((o) => (
                  <a key={o.id} href={o.productUrl} target="_blank" rel="noreferrer" className="bento-tile" style={{ flexDirection: "row", justifyContent: "space-between" }}>
                    <span><strong>{o.retailer}</strong> · {o.variantKey} ({o.availability})</span>
                    <strong className="tabular">{o.priceInr ? formatPriceInr(o.priceInr) : "Check site"}</strong>
                  </a>
                ))}
              </div>
            ) : (
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                {retailerLinks.map((l) => (
                  <a key={l.retailer} href={l.url} target="_blank" rel="noreferrer" className="btn btn-secondary">
                    {l.label} (Search) <ExternalLink size={14} />
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "reviews" && (
        <div style={{ display: "grid", gap: 20 }}>
          <form onSubmit={(e) => void handleReviewSubmit(e)} className="surface-card" style={{ display: "grid", gap: 12 }}>
            <h3 style={{ margin: 0 }}>Write a genuine owner review</h3>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              <select className="input" style={{ width: 160 }} value={reviewRating} onChange={(e) => setReviewRating(Number(e.target.value))}>
                {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} / 5 Stars</option>)}
              </select>
              <input className="input" style={{ flex: 1 }} value={reviewTitle} onChange={(e) => setReviewTitle(e.target.value)} placeholder="Review title" required />
            </div>
            <textarea className="input" rows={3} value={reviewBody} onChange={(e) => setReviewBody(e.target.value)} placeholder="Share real-world battery, camera, and performance experience (min 15 chars)…" required minLength={15} />
            <div>
              <button type="submit" className="btn btn-primary">Publish review</button>
            </div>
          </form>

          {reviews.length === 0 ? (
            <div className="surface-card" style={{ color: "var(--text-secondary)" }}>
              No user reviews have been submitted yet for this smartphone.
            </div>
          ) : (
            reviews.map((r) => (
              <article key={r.id} className="surface-card">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <strong>{r.title}</strong>
                  <span className="pill"><Star size={11} /> {r.ratings.overall}/5</span>
                </div>
                <p style={{ margin: "8px 0", fontSize: 13.5 }}>{r.body}</p>
                <div style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
                  By {r.authorLabel} · {r.createdAt} {r.verifiedPurchase ? "· Verified buyer" : "· Unverified purchase"}
                </div>
              </article>
            ))
          )}
        </div>
      )}

      {tab === "accessories" && (
        <div className="bento-grid">
          {accessories.map((acc) => (
            <div key={acc.slug} className="bento-tile">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong>{acc.name}</strong>
                <span className={`pill ${acc.compatibility === "verified_compatible" ? "pill-verified" : acc.compatibility === "incompatible" ? "pill-danger" : ""}`}>
                  {acc.compatibility.replace("_", " ")}
                </span>
              </div>
              <span>{acc.notes}</span>
            </div>
          ))}
        </div>
      )}

      {tab === "alternatives" && (
        <div className="phone-grid">
          {similar.map((s) => <PhoneCard key={s.slug} phone={s} />)}
        </div>
      )}
    </div>
  );
}
