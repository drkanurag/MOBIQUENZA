import { Link, NavLink } from "react-router-dom";
import {
  Bot,
  Compass,
  GitCompare,
  Heart,
  Languages,
  Moon,
  Search,
  Smartphone,
  Sparkles,
  Sun,
  User,
} from "lucide-react";
import { useAppState } from "../../context/AppStateContext.js";
import { t } from "../../utils/format.js";

export function Navbar() {
  const {
    theme,
    toggleTheme,
    lang,
    toggleLang,
    session,
    setAuthOpen,
    compareItems,
    favorites,
    setCommandOpen,
    setAiOpen,
  } = useAppState();

  return (
    <>
      <header className="navbar">
        <div className="container navbar-inner">
          <Link to="/" className="brand-lockup" aria-label="MOBIQUENZA Home">
            <span className="brand-mark">M</span>
            <span className="brand-name">MOBIQUENZA</span>
          </Link>

          <nav className="nav-links" aria-label="Main navigation">
            <NavLink to="/phones" className={({ isActive }) => `nav-link ${isActive ? "is-active" : ""}`}>
              {t(lang, "smartphones")}
            </NavLink>
            <NavLink to="/compare" className={({ isActive }) => `nav-link ${isActive ? "is-active" : ""}`}>
              {t(lang, "compare")}
            </NavLink>
            <NavLink to="/find-my-phone" className={({ isActive }) => `nav-link ${isActive ? "is-active" : ""}`}>
              {t(lang, "findMyPhone")}
            </NavLink>
            <NavLink to="/upgrade-advisor" className={({ isActive }) => `nav-link ${isActive ? "is-active" : ""}`}>
              {t(lang, "upgradeAdvisor")}
            </NavLink>
            <NavLink to="/accessories" className={({ isActive }) => `nav-link ${isActive ? "is-active" : ""}`}>
              {t(lang, "accessories")}
            </NavLink>
            <NavLink to="/launches" className={({ isActive }) => `nav-link ${isActive ? "is-active" : ""}`}>
              {t(lang, "launches")}
            </NavLink>
            <NavLink to="/news" className={({ isActive }) => `nav-link ${isActive ? "is-active" : ""}`}>
              Pulse
            </NavLink>
            <NavLink to="/guides" className={({ isActive }) => `nav-link ${isActive ? "is-active" : ""}`}>
              {t(lang, "guides")}
            </NavLink>
          </nav>

          <div className="nav-actions">
            <button
              type="button"
              className="cmd-trigger"
              onClick={() => setCommandOpen(true)}
              aria-label="Open global search (Ctrl+K)"
            >
              <Search size={14} />
              <span>Search</span>
              <span className="kbd">Ctrl K</span>
            </button>

            <button
              type="button"
              className="icon-btn"
              onClick={() => setAiOpen(true)}
              title="Ask Mobi AI"
              aria-label="Open Mobi AI assistant"
            >
              <Bot size={16} />
            </button>

            <Link to="/compare" className="icon-btn" title="Compare phones" aria-label={`Compare (${compareItems.length})`}>
              <GitCompare size={16} />
              {compareItems.length > 0 && <span className="badge-dot">{compareItems.length}</span>}
            </Link>

            <Link to="/account" className="icon-btn" title="Favorites & Account" aria-label="Favorites & Account">
              <Heart size={16} />
              {favorites.length > 0 && <span className="badge-dot">{favorites.length}</span>}
            </Link>

            <button
              type="button"
              className="icon-btn"
              onClick={toggleLang}
              title={lang === "en" ? "Switch to Hindi" : "Switch to English"}
              aria-label="Toggle language"
            >
              <Languages size={16} />
            </button>

            <button
              type="button"
              className="icon-btn"
              onClick={toggleTheme}
              title={theme === "dark" ? "Light mode" : "Dark mode"}
              aria-label="Toggle theme"
            >
              {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            </button>

            {session ? (
              <Link to="/account" className="btn btn-secondary" style={{ padding: "7px 12px", fontSize: 12.5 }}>
                <User size={14} /> {session.user.email.split("@")[0]}
              </Link>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                style={{ padding: "7px 14px", fontSize: 12.5 }}
                onClick={() => setAuthOpen(true)}
              >
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>

      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        <NavLink to="/phones" className={({ isActive }) => (isActive ? "is-active" : "")}>
          <Smartphone size={18} />
          <span>Phones</span>
        </NavLink>
        <button type="button" onClick={() => setCommandOpen(true)}>
          <Search size={18} />
          <span>Search</span>
        </button>
        <NavLink to="/compare" className={({ isActive }) => (isActive ? "is-active" : "")}>
          <GitCompare size={18} />
          <span>Compare{compareItems.length > 0 ? ` (${compareItems.length})` : ""}</span>
        </NavLink>
        <NavLink to="/find-my-phone" className={({ isActive }) => (isActive ? "is-active" : "")}>
          <Sparkles size={18} />
          <span>Finder</span>
        </NavLink>
        <NavLink to="/account" className={({ isActive }) => (isActive ? "is-active" : "")}>
          <Compass size={18} />
          <span>Account</span>
        </NavLink>
      </nav>
    </>
  );
}
