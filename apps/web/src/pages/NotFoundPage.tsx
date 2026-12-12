import { Link } from "react-router-dom";
import { Compass, Home, Search } from "lucide-react";

export function NotFoundPage() {
  return (
    <div className="container page-section">
      <div className="surface-card" style={{ textAlign: "center", padding: "56px 24px", maxWidth: 640, margin: "0 auto" }}>
        <span className="pill" style={{ marginBottom: 12 }}>404 — Page Not Found</span>
        <h1 className="section-heading" style={{ margin: "0 0 12px" }}>We couldn’t find that page.</h1>
        <p style={{ color: "var(--text-secondary)", marginBottom: 24 }}>
          The smartphone, guide, or route you requested may have moved or does not exist. Try searching the catalogue or exploring our finder.
        </p>
        <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
          <Link to="/" className="btn btn-primary interactive-button">
            <Home size={16} /> Back to Home
          </Link>
          <Link to="/phones" className="btn btn-secondary interactive-button">
            <Search size={16} /> Browse Smartphones
          </Link>
          <Link to="/find-my-phone" className="btn btn-ghost interactive-button">
            <Compass size={16} /> Find My Phone
          </Link>
        </div>
      </div>
    </div>
  );
}
