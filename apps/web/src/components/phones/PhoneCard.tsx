import { useState } from "react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "motion/react";
import { Battery, Cpu, GitCompare, Heart, Monitor, Smartphone, Wifi } from "lucide-react";
import type { Phone } from "@mobiquenza/contracts";
import { useAppState } from "../../context/AppStateContext.js";
import { formatRevealDate, phoneDisplayPrice, priceTypeLabel } from "../../utils/format.js";
import { ProductImage } from "../motion/MotionPrimitives.js";

export type CardViewMode = "detailed" | "compact" | "list";

export function PhoneCard({
  phone,
  view = "detailed",
}: {
  phone: Phone;
  view?: CardViewMode;
}) {
  const reduceMotion = useReducedMotion();
  const { favorites, toggleFavorite, compareItems, toggleCompare } = useAppState();
  const [imgAttempt, setImgAttempt] = useState(0);

  const candidates = [phone.rearPhotoUrl, phone.photoUrl].filter((u): u is string => Boolean(u));
  const activeUrl = candidates[imgAttempt] ?? null;

  const isSaved = favorites.includes(phone.slug);
  const isCompared = compareItems.some((c) => c.slug === phone.slug);
  const dateStr = formatRevealDate(phone.launchDate, phone.releaseYear);

  return (
    <motion.article
      initial={reduceMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.24 }}
      className={`phone-card ${view === "list" ? "view-list" : ""}`}
    >
      <Link to={`/phones/${phone.slug}`} className="card-media" aria-label={`View ${phone.brand} ${phone.model}`}>
        <div className="card-badges-top">
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <span className="pill">{dateStr}</span>
            {phone.normalized?.network5gStatus === "supported" && (
              <span className="pill pill-5g">
                <Wifi size={10} /> 5G
              </span>
            )}
          </div>
          <button
            type="button"
            className={`card-fav-btn ${isSaved ? "is-saved" : ""}`}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              void toggleFavorite(phone.slug);
            }}
            aria-label={isSaved ? "Remove from favorites" : "Save to favorites"}
            aria-pressed={isSaved}
          >
            <Heart size={15} fill={isSaved ? "currentColor" : "none"} />
          </button>
        </div>

        {activeUrl ? (
          <ProductImage
            slug={phone.slug}
            imageUrl={activeUrl}
            name={`${phone.brand} ${phone.model}`}
            className="phone-image"
            onError={() => setImgAttempt((n) => n + 1)}
          />
        ) : (
          <div style={{ textAlign: "center", color: "#64748b", fontSize: 12 }}>
            <Smartphone size={36} strokeWidth={1.5} />
            <div>Photo unavailable</div>
          </div>
        )}
      </Link>

      <div className="card-body">
        <div className="card-brand">{phone.brand}</div>
        <Link to={`/phones/${phone.slug}`}>
          <h3 className="card-title">{phone.model}</h3>
        </Link>

        <div className="card-price-row">
          <span className="card-price tabular">{phoneDisplayPrice(phone)}</span>
          <span className="card-price-label">{priceTypeLabel(phone.priceType, phone.priceInr)}</span>
        </div>

        {view !== "compact" && (
          <div className="card-specs-list">
            <span title={phone.specs.chipset ?? "Chipset"}>
              <Cpu size={13} /> {phone.specs.chipset || "SoC unlisted"}
            </span>
            <span title={phone.specs.display ?? "Display"}>
              <Monitor size={13} /> {phone.normalized?.displayInches ? `${phone.normalized.displayInches}"` : "Display"}
              {phone.normalized?.refreshRateHz ? ` · ${phone.normalized.refreshRateHz}Hz` : ""}
            </span>
            <span title={phone.specs.battery ?? "Battery"}>
              <Battery size={13} /> {phone.normalized?.batteryMah ? `${phone.normalized.batteryMah} mAh` : "Battery unlisted"}
            </span>
            <span title={phone.specs.rearCamera ?? "Camera"}>
              {phone.normalized?.ramMaxGb ? `${phone.normalized.ramMaxGb}GB RAM` : "RAM unlisted"}
              {phone.normalized?.storageMaxGb ? ` · ${phone.normalized.storageMaxGb}GB` : ""}
            </span>
          </div>
        )}

        <div className="card-actions">
          <button
            type="button"
            className={`btn ${isCompared ? "btn-primary" : "btn-secondary"}`}
            onClick={() =>
              toggleCompare({
                slug: phone.slug,
                brand: phone.brand,
                model: phone.model,
                color: phone.color,
                photoUrl: phone.photoUrl,
                rearPhotoUrl: phone.rearPhotoUrl,
                priceInr: phone.priceInr,
                priceInformation: phone.priceInformation,
                releaseYear: phone.releaseYear,
              })
            }
            aria-pressed={isCompared}
          >
            <GitCompare size={14} /> {isCompared ? "Comparing" : "Compare"}
          </button>
          <Link to={`/phones/${phone.slug}`} className="btn btn-secondary">
            Details
          </Link>
        </div>
      </div>
    </motion.article>
  );
}

export function PhoneCardSkeleton() {
  return (
    <div className="phone-card" aria-hidden="true">
      <div className="skeleton" style={{ height: 215, borderRadius: 0 }} />
      <div className="card-body">
        <div className="skeleton" style={{ height: 12, width: "35%" }} />
        <div className="skeleton" style={{ height: 20, width: "80%" }} />
        <div className="skeleton" style={{ height: 18, width: "55%" }} />
        <div className="skeleton" style={{ height: 48, width: "100%" }} />
        <div style={{ display: "flex", gap: 8 }}>
          <div className="skeleton" style={{ height: 34, flex: 1 }} />
          <div className="skeleton" style={{ height: 34, flex: 1 }} />
        </div>
      </div>
    </div>
  );
}
