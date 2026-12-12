import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Compass, LayoutGrid, LogOut, Ticket } from "lucide-react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Navigate,
  NavLink,
  Outlet,
  Route,
  Routes,
} from "react-router-dom";
import { Brand } from "./components/ui";
import { AdminPage } from "./features/AdminPage";
import { AuthPage } from "./features/AuthPage";
import { BookingsPage } from "./features/BookingsPage";
import { Catalogue } from "./features/Catalogue";
import { SessionProvider, useSession } from "./lib/session";
import "./styles.css";

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 15_000 } },
});

function Layout() {
  const { session, signOut } = useSession();
  if (!session) return <Navigate to="/login" replace />;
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
              <NavLink to="/admin">
                <LayoutGrid size={16} aria-hidden /> Manage
              </NavLink>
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
    <AdminPage />
  ) : (
    <Navigate to="/" replace />
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <SessionProvider>
          <Routes>
            <Route
              path="/login"
              element={<AuthPage key="login" mode="login" />}
            />
            <Route
              path="/register"
              element={<AuthPage key="register" mode="register" />}
            />
            <Route element={<Layout />}>
              <Route index element={<Catalogue />} />
              <Route path="/bookings" element={<BookingsPage />} />
              <Route path="/admin" element={<AdminOnly />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </SessionProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
