import { Link } from "react-router-dom";
import { useAppState } from "../../context/AppStateContext.js";

export function Footer() {
  const { statistics } = useAppState();
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-grid">
          <div>
            <Link to="/" className="brand-lockup" style={{ marginBottom: 12 }}>
              <span className="brand-mark">M</span>
              <span className="brand-name">MOBIQUENZA</span>
            </Link>
            <p style={{ color: "var(--text-secondary)", fontSize: 13, lineHeight: 1.6, maxWidth: 360 }}>
              India smartphone discovery, specification comparison, and accessory compatibility guide.
              {statistics && (
                <> Currently indexing <strong>{statistics.totalPhones.toLocaleString()}</strong> models across{" "}
                <strong>{statistics.totalBrands}</strong> brands.</>
              )}
            </p>
            <p style={{ color: "var(--text-secondary)", fontSize: 11.5, lineHeight: 1.5 }}>
              Affiliate &amp; Data Disclosure: Retailer links open search queries or verified partner pages. Historical
              catalogue prices and retail stock status must always be confirmed with the seller before purchase.
            </p>
          </div>

          <div>
            <h4>Discover</h4>
            <ul>
              <li><Link to="/phones">All Smartphones</Link></li>
              <li><Link to="/brands">Shop by Brand</Link></li>
              <li><Link to="/launches">Latest Launches &amp; Review Queue</Link></li>
              <li><Link to="/accessories">Accessory Compatibility</Link></li>
            </ul>
          </div>

          <div>
            <h4>Decision Tools</h4>
            <ul>
              <li><Link to="/compare">Side-by-Side Compare</Link></li>
              <li><Link to="/find-my-phone">Find My Perfect Phone</Link></li>
              <li><Link to="/upgrade-advisor">Upgrade Advisor</Link></li>
              <li><Link to="/guides">Buying Guides &amp; FAQ</Link></li>
            </ul>
          </div>

          <div>
            <h4>Account &amp; Transparency</h4>
            <ul>
              <li><Link to="/account">My MOBIQUENZA</Link></li>
              <li><Link to="/admin">Data Quality &amp; Admin</Link></li>
            </ul>
          </div>
        </div>
      </div>
    </footer>
  );
}
