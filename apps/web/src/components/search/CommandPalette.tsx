import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Search, Sparkles, X } from "lucide-react";
import { suggestSearch } from "../../api.js";
import { useAppState } from "../../context/AppStateContext.js";
import { formatPriceInr } from "../../utils/format.js";

export function CommandPalette() {
  const { commandOpen, setCommandOpen } = useAppState();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Array<{
    slug: string;
    brand: string;
    model: string;
    releaseYear: number;
    priceInr: number | null;
    priceInformation: string;
    photoUrl: string | null;
  }>>([]);
  const [popular, setPopular] = useState<Array<{ query: string; searchCount: number }>>([]);
  const [recent, setRecent] = useState<string[]>(() => {
    try {
      return JSON.parse(window.localStorage.getItem("mobiquenza-search-history") || "[]") as string[];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (!commandOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCommandOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [commandOpen, setCommandOpen]);

  useEffect(() => {
    if (!commandOpen) return;
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      suggestSearch(q, ctrl.signal)
        .then((res) => {
          setResults(res.suggestions);
          setPopular(res.popular);
        })
        .catch(() => undefined);
    }, 150);
    return () => {
      ctrl.abort();
      window.clearTimeout(timer);
    };
  }, [q, commandOpen]);

  if (!commandOpen) return null;

  function goSearch(term: string) {
    const trimmed = term.trim();
    if (!trimmed) return;
    const next = [trimmed, ...recent.filter((x) => x !== trimmed)].slice(0, 6);
    setRecent(next);
    window.localStorage.setItem("mobiquenza-search-history", JSON.stringify(next));
    setCommandOpen(false);
    navigate(`/phones?q=${encodeURIComponent(trimmed)}`);
  }

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setCommandOpen(false)}>
      <div className="modal-panel" role="dialog" aria-modal="true" aria-label="Global phone search">
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 16px", borderBottom: "1px solid var(--border)" }}>
          <Search size={18} style={{ color: "var(--text-secondary)" }} />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && goSearch(q)}
            placeholder="Search phone, chipset, or e.g. 'Samsung under 20000'…"
            style={{ flex: 1, border: 0, background: "transparent", outline: "none", fontSize: 15 }}
          />
          <button type="button" className="btn btn-ghost" style={{ padding: 6 }} onClick={() => setCommandOpen(false)} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div style={{ padding: 14, maxHeight: 420, overflowY: "auto", display: "grid", gap: 12 }}>
          {q.trim().length >= 2 && (
            <button
              type="button"
              className="btn btn-secondary"
              style={{ justifyContent: "space-between" }}
              onClick={() => goSearch(q)}
            >
              <span><Sparkles size={14} style={{ marginRight: 6 }} /> Search catalog for &ldquo;{q.trim()}&rdquo;</span>
              <ArrowRight size={14} />
            </button>
          )}

          {results.length > 0 && (
            <div style={{ display: "grid", gap: 6 }}>
              <div style={{ font: "600 11px var(--font-mono)", color: "var(--text-secondary)", textTransform: "uppercase" }}>
                Matching Models
              </div>
              {results.map((item) => (
                <button
                  key={item.slug}
                  type="button"
                  onClick={() => {
                    setCommandOpen(false);
                    navigate(`/phones/${item.slug}`);
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    padding: "9px 12px",
                    borderRadius: 10,
                    border: "1px solid var(--border)",
                    background: "var(--surface-soft)",
                    textAlign: "left",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    {item.photoUrl && (
                      <img src={item.photoUrl} alt="" referrerPolicy="no-referrer" style={{ width: 28, height: 34, objectFit: "contain", background: "#fff", borderRadius: 4, padding: 2 }} />
                    )}
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13.5 }}>{item.brand} {item.model}</div>
                      <div style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>{item.releaseYear}</div>
                    </div>
                  </div>
                  <span className="tabular" style={{ fontSize: 12.5, fontWeight: 600, color: "var(--primary)" }}>
                    {item.priceInr !== null ? formatPriceInr(item.priceInr) : item.priceInformation || "Undisclosed"}
                  </span>
                </button>
              ))}
            </div>
          )}

          {q.trim().length < 2 && (
            <>
              <div style={{ display: "grid", gap: 6 }}>
                <div style={{ font: "600 11px var(--font-mono)", color: "var(--text-secondary)", textTransform: "uppercase" }}>
                  Try Natural Queries
                </div>
                <div className="chip-row">
                  {["Samsung phones under 20000", "Phones with 6000mAh battery", "5G phones with AMOLED display", "Compact Android phones"].map((sample) => (
                    <button key={sample} type="button" className="chip" onClick={() => goSearch(sample)}>
                      {sample}
                    </button>
                  ))}
                </div>
              </div>

              {recent.length > 0 && (
                <div style={{ display: "grid", gap: 6 }}>
                  <div style={{ font: "600 11px var(--font-mono)", color: "var(--text-secondary)", textTransform: "uppercase" }}>
                    Recent Searches
                  </div>
                  <div className="chip-row">
                    {recent.map((item) => (
                      <button key={item} type="button" className="chip" onClick={() => goSearch(item)}>
                        {item}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {popular.length > 0 && (
                <div style={{ display: "grid", gap: 6 }}>
                  <div style={{ font: "600 11px var(--font-mono)", color: "var(--text-secondary)", textTransform: "uppercase" }}>
                    Popular Searches
                  </div>
                  <div className="chip-row">
                    {popular.map((item) => (
                      <button key={item.query} type="button" className="chip" onClick={() => goSearch(item.query)}>
                        {item.query} ({item.searchCount})
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
