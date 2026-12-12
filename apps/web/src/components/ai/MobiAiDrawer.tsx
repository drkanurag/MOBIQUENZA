import { useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import { Bot, Send, X } from "lucide-react";
import { askMobiAi } from "../../api.js";
import { useAppState } from "../../context/AppStateContext.js";
import { formatPriceInr } from "../../utils/format.js";

export function MobiAiDrawer() {
  const { aiOpen, setAiOpen } = useAppState();
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [response, setResponse] = useState<{
    answer: string;
    phones: Array<{
      slug: string;
      brand: string;
      model: string;
      releaseYear: number;
      priceInr: number | null;
      priceInformation: string;
      summary: string;
      sourceName: string;
      sourceUrl: string;
      photoUrl: string | null;
    }>;
  } | null>(null);

  if (!aiOpen) return null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!question.trim()) return;
    setBusy(true);
    try {
      const res = await askMobiAi(question.trim());
      setResponse({ answer: res.answer, phones: res.phones });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setAiOpen(false)}>
      <section className="modal-panel" style={{ maxWidth: 600, padding: 24 }} role="dialog" aria-modal="true" aria-label="Mobi AI Assistant">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Bot size={20} style={{ color: "var(--primary)" }} />
            <div>
              <h2 style={{ margin: 0, fontSize: 18 }}>Mobi AI — Grounded Catalog Assistant</h2>
              <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                Answers strictly from verified MOBIQUENZA database records.
              </span>
            </div>
          </div>
          <button type="button" className="btn btn-ghost" style={{ padding: 6 }} onClick={() => setAiOpen(false)} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="chip-row" style={{ marginBottom: 14 }}>
          {[
            "Samsung phones under 20000",
            "5G phones with AMOLED display",
            "Phones with 6000mAh battery",
            "iPhones with USB-C",
          ].map((preset) => (
            <button key={preset} type="button" className="chip" onClick={() => setQuestion(preset)}>
              {preset}
            </button>
          ))}
        </div>

        <form onSubmit={(e) => void submit(e)} style={{ display: "flex", gap: 8 }}>
          <input
            className="input"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about phones, budgets, battery, 5G, or features…"
          />
          <button type="submit" className="btn btn-primary" disabled={busy}>
            <Send size={14} /> {busy ? "…" : "Ask"}
          </button>
        </form>

        {response && (
          <div style={{ marginTop: 18, display: "grid", gap: 12 }}>
            <div style={{ padding: 12, borderRadius: 12, background: "var(--surface-soft)", fontSize: 13.5 }}>
              {response.answer}
            </div>
            {response.phones.map((p) => (
              <Link
                key={p.slug}
                to={`/phones/${p.slug}`}
                onClick={() => setAiOpen(false)}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                  padding: 12,
                  borderRadius: 12,
                  border: "1px solid var(--border)",
                }}
              >
                <div>
                  <strong>{p.brand} {p.model} ({p.releaseYear})</strong>
                  <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>{p.summary}</div>
                  <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>Source: {p.sourceName}</div>
                </div>
                <span className="tabular" style={{ fontWeight: 700, color: "var(--primary)", flexShrink: 0 }}>
                  {p.priceInr !== null ? formatPriceInr(p.priceInr) : p.priceInformation || "Undisclosed"}
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
