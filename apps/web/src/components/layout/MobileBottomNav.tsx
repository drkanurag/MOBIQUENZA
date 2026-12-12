import { NavLink } from "react-router-dom";
import { Compass, GitCompare, Home, Newspaper, Smartphone } from "lucide-react";

export function MobileBottomNav() {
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
        <span>Compare</span>
      </NavLink>
      <NavLink to="/find-my-phone" className={({ isActive }) => (isActive ? "active" : "")}>
        <Compass size={18} />
        <span>Finder</span>
      </NavLink>
      <NavLink to="/news" className={({ isActive }) => (isActive ? "active" : "")}>
        <Newspaper size={18} />
        <span>Pulse</span>
      </NavLink>
    </nav>
  );
}
