import type { PhoneDetail } from "@mobiquenza/contracts";

function parseDimensions(raw?: string): { height: number; width: number; thickness: number } | null {
  if (!raw) return null;
  const match = raw.match(/(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)/i);
  if (!match) return null;
  const height = Number(match[1]);
  const width = Number(match[2]);
  const thickness = Number(match[3]);
  if (!Number.isFinite(height) || !Number.isFinite(width) || height < 80 || width < 40) return null;
  return { height, width, thickness };
}

export function PhoneSizeOutline({ phones }: { phones: PhoneDetail[] }) {
  const parsed = phones.map((p) => ({
    phone: p,
    dims: parseDimensions(p.attributes?.dimensions_mm ?? p.attributes?.dimensions),
  }));

  if (!parsed.some((item) => item.dims !== null)) {
    return null;
  }

  const maxH = Math.max(...parsed.map((item) => item.dims?.height ?? 0), 170);

  return (
    <section className="surface-card" style={{ marginTop: 18 }}>
      <h2 style={{ margin: "0 0 6px", fontSize: 18 }}>Proportional Physical Size Comparison</h2>
      <p style={{ margin: "0 0 16px", fontSize: 13, color: "var(--text-secondary)" }}>
        Scaled proportionally from sourced body dimensions (mm).
      </p>
      <div style={{ display: "flex", gap: 24, flexWrap: "wrap", alignItems: "flex-end" }}>
        {parsed.map(({ phone, dims }) => {
          if (!dims) {
            return (
              <div key={phone.slug} style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                <strong>{phone.model}</strong>: Dimensions unavailable
              </div>
            );
          }
          const scale = 140 / maxH;
          const w = Math.round(dims.width * scale);
          const h = Math.round(dims.height * scale);
          return (
            <div key={phone.slug} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
              <svg width={w + 8} height={h + 8} role="img" aria-label={`${phone.brand} ${phone.model} ${dims.height} by ${dims.width} mm`}>
                <rect
                  x={4}
                  y={4}
                  width={w}
                  height={h}
                  rx={Math.max(6, Math.round(w * 0.14))}
                  fill="var(--surface-muted)"
                  stroke="var(--brand)"
                  strokeWidth={2}
                />
                <text
                  x={(w + 8) / 2}
                  y={(h + 8) / 2}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill="var(--text)"
                  fontSize="10"
                  fontWeight="700"
                >
                  {dims.height}×{dims.width}
                </text>
              </svg>
              <div style={{ textAlign: "center", fontSize: 12 }}>
                <div style={{ fontWeight: 700 }}>{phone.model}</div>
                <div style={{ color: "var(--text-secondary)" }}>
                  {dims.thickness} mm thick · {phone.normalized?.weightG ? `${phone.normalized.weightG}g` : "Weight unlisted"}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
