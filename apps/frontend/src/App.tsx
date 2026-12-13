import { Compass, LayoutGrid, LogOut, ScanLine, Ticket } from "lucide-react";
import {
  Navigate,
  NavLink,
  Outlet,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { Brand } from "./components/ui";
import { AdminPage } from "./features/AdminPage";
import { AnalyticsPage } from "./features/AnalyticsPage";
import { AuthPage } from "./features/AuthPage";
import { BookingsPage } from "./features/BookingsPage";
import { Catalogue } from "./features/Catalogue";
import { EventDetailsPage } from "./features/EventDetailsPage";
import { GatePage } from "./features/GatePage";
import { useSession } from "./lib/session";
import "./gate.css";

function Layout() {
  const { session, signOut } = useSession();
  const { pathname, search, hash } = useLocation();
  if (!session)
    return (
      <Navigate
        to="/login"
        replace
        state={{ returnTo: pathname + search + hash }}
      />
    );
  const { user } = session;

  return (
    <div className="site">
      <header className="site-header">
        <div className="header-inner">
          <Brand />
          <nav className="navigation" aria-label="Main navigation">
            <NavLink to="/" end>
              <Compass size={17} aria-hidden /> Discover
            </NavLink>
            <NavLink to="/bookings">
              <Ticket size={17} aria-hidden /> My bookings
            </NavLink>
            {user.role === "ADMIN" && (
              <>
                <NavLink to="/admin" end>
                  <LayoutGrid size={16} aria-hidden /> Manage
                </NavLink>
                <NavLink to="/admin/gate" aria-label="Gate Management">
                  <ScanLine size={17} aria-hidden /> Gate
                </NavLink>
              </>
            )}
          </nav>
          <div className="account">
            <span className="avatar" aria-hidden>
              {user.name
                .trim()
                .split(/\s+/)
                .slice(0, 2)
                .map((name) => name[0].toUpperCase())
                .join("")}
            </span>
            <span className="account-name">{user.name}</span>
            <button
              className="icon-button"
              onClick={signOut}
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut size={19} />
            </button>
          </div>
        </div>
      </header>
      <Outlet />
      <footer className="site-footer">
        <div className="page-shell">
          <Brand />
          <span>Live events &amp; tickets</span>
        </div>
      </footer>
    </div>
  );
}

function AdminOnly() {
  return useSession().session?.user.role === "ADMIN" ? (
    <Outlet />
  ) : (
    <Navigate to="/" replace />
  );
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<AuthPage key="login" mode="login" />} />
      <Route
        path="/register"
        element={<AuthPage key="register" mode="register" />}
      />
      <Route element={<Layout />}>
        <Route index element={<Catalogue />} />
        <Route path="/events/:eventId" element={<EventDetailsPage />} />
        <Route path="/bookings" element={<BookingsPage />} />
        <Route element={<AdminOnly />}>
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/admin/analytics" element={<AnalyticsPage />} />
          <Route path="/admin/gate" element={<GatePage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
