import { ChartNoAxesCombined, LayoutGrid, ScanLine } from "lucide-react";
import { NavLink } from "react-router-dom";

export function AdminNavigation() {
  return (
    <nav className="admin-navigation" aria-label="Administration">
      <NavLink to="/admin" end>
        <LayoutGrid size={17} aria-hidden /> Events
      </NavLink>
      <NavLink to="/admin/analytics">
        <ChartNoAxesCombined size={17} aria-hidden /> Booking analytics
      </NavLink>
      <NavLink to="/admin/gate">
        <ScanLine size={17} aria-hidden /> Gate operations
      </NavLink>
    </nav>
  );
}
