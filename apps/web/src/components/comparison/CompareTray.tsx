import { Link, useLocation } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowRight, Trash2, X } from "lucide-react";
import { useAppState } from "../../context/AppStateContext.js";

export function CompareTray() {
  const { compareItems, toggleCompare, clearCompare } = useAppState();
  const { pathname } = useLocation();
  const reduceMotion = useReducedMotion();

  const visible = compareItems.length > 0 && pathname !== "/compare";

  return (
    <AnimatePresence>
      {visible && (
        <motion.aside
          initial={reduceMotion ? false : { opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduceMotion ? undefined : { opacity: 0, y: 20 }}
          transition={{ duration: reduceMotion ? 0 : 0.2 }}
          className="compare-tray"
          aria-label="Comparison tray"
        >
          <div className="compare-tray-list">
            {compareItems.map((item) => {
              const img = item.rearPhotoUrl || item.photoUrl;
              return (
                <div className="compare-tray-item" key={item.slug}>
                  {img && <img src={img} alt="" referrerPolicy="no-referrer" />}
                  <span>{item.brand} {item.model}</span>
                  <button
                    type="button"
                    style={{ border: 0, background: "transparent", padding: 0, display: "grid" }}
                    onClick={() => toggleCompare(item)}
                    aria-label={`Remove ${item.model}`}
                  >
                    <X size={14} />
                  </button>
                </div>
              );
            })}
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexShrink: 0 }}>
            <button type="button" className="btn btn-ghost" style={{ padding: "7px 10px", fontSize: 12 }} onClick={clearCompare}>
              <Trash2 size={14} /> Clear
            </button>
            <Link to={`/compare?phones=${encodeURIComponent(compareItems.map((i) => i.slug).join(","))}`} className="btn btn-primary" style={{ padding: "8px 14px", fontSize: 12.5 }}>
              Compare ({compareItems.length}) <ArrowRight size={14} />
            </Link>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
