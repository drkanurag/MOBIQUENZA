import { NavLink } from "react-router-dom";
import { GitCompare, Home, Newspaper, Smartphone, User } from "lucide-react";
import { useAppState } from "../../context/AppStateContext.js";

export function MobileBottomNav() {
  const { compareItems } = useAppState();
  return (
    <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
      <NavLink to="/" end className={({ isActive }) => (isActive ? "active" : "")}>
        <Home size={18} />
        <span>Home</span>
      </NavLink>
      <NavLink to="/phones" className={({ isActive }) => (isActive ? "active" : "")}>
        <Smartphone size={18} />
        <span>Phones</span>
      </NavLink>
      <NavLink to="/compare" className={({ isActive }) => (isActive ? "active" : "")}>
        <GitCompare size={18} />
        <span>Compare{compareItems.length > 0 ? ` (${compareItems.length})` : ""}</span>
      </NavLink>
      <NavLink to="/news" className={({ isActive }) => (isActive ? "active" : "")}>
        <Newspaper size={18} />
        <span>Pulse</span>
      </NavLink>
      <NavLink to="/account" className={({ isActive }) => (isActive ? "active" : "")}>
        <User size={18} />
        <span>Account</span>
      </NavLink>
    </nav>
  );
}
