import { Link } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import { useQuery } from "@tanstack/react-query";

async function fetchSoftwareSupport(): Promise<{
  items: Array<{
    slug: string;
    brand: string;
    model: string;
    releaseYear: number;
    launchOs: string | null;
    osUpdatesPolicy: string | null;
    promisedOsUpgrades: number | null;
    securitySupportUntil: string | null;
    latestDocumentedOs: string | null;
  }>;
}> {
  const res = await fetch("/api/catalog/software-support", { credentials: "same-origin" });
  if (!res.ok) throw new Error("Failed to load software support records");
  return res.json();
}

export function SoftwareSupportPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["software-support-list"],
    queryFn: fetchSoftwareSupport,
  });

  return (
    <div className="container page-section">
      <div className="section-head">
        <div>
          <span className="pill" style={{ marginBottom: 8 }}>
            <ShieldCheck size={12} /> Software & Security Tracker
          </span>
          <h1 className="section-heading" style={{ margin: 0 }}>Documented OS & Security Update Policies</h1>
          <p className="body-copy" style={{ margin: "6px 0 0" }}>
            Track launch OS, manufacturer-documented upgrade commitments, and verified security support horizons without fabricated end-of-life dates.
          </p>
        </div>
      </div>

      {isLoading && <div className="skeleton" style={{ height: 320 }} />}
      {error && <div className="surface-card" style={{ color: "var(--danger)" }}>Unable to load software support tracker.</div>}

      {data && (
        <div className="surface-card" style={{ overflowX: "auto" }}>
          <table className="spec-table">
            <thead>
              <tr>
                <th>Smartphone</th>
                <th>Release Year</th>
                <th>Launch OS</th>
                <th>Documented Update Policy</th>
                <th>Security Support Until</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((item) => (
                <tr key={item.slug}>
                  <th>
                    <Link to={`/phones/${item.slug}`} style={{ color: "var(--brand)" }}>
                      {item.brand} {item.model}
                    </Link>
                  </th>
                  <td className="tabular">{item.releaseYear}</td>
                  <td>{item.launchOs ?? "Not documented"}</td>
                  <td>{item.osUpdatesPolicy ?? (item.promisedOsUpgrades ? `${item.promisedOsUpgrades} OS upgrades` : "Not established")}</td>
                  <td>{item.securitySupportUntil ?? "Not established"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
