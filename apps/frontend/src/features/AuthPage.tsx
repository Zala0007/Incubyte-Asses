import { ArrowRight, Compass, Eye, EyeOff, TicketCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { Brand, ErrorNotice } from "../components/ui";
import { errorText, request } from "../lib/api";
import { useSession } from "../lib/session";
import type { Session } from "../types";

export function AuthPage({ mode }: { mode: "login" | "register" }) {
  const { session, expired, signIn } = useSession();
  const { state } = useLocation();
  const register = mode === "register";
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);

  if (session) {
    const target: unknown = state?.returnTo;
    const safeTarget =
      typeof target === "string" && /^\/(?![/\\])[^\\\t\r\n]*$/.test(target)
        ? target
        : "/";
    return <Navigate to={safeTarget} replace />;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const credentials = {
      email: form.get("email"),
      password: form.get("password"),
    };
    const body = register
      ? { ...credentials, name: form.get("name") }
      : credentials;
    setError("");
    setPending(true);
    try {
      signIn(await request<Session>("/auth/" + mode, { method: "POST", body }));
    } catch (error) {
      setError(errorText(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="auth-layout">
      <section className="auth-panel">
        <Brand />
        <div className="auth-form">
          <h1>{register ? "Get your seat." : "Welcome back."}</h1>
          <p>
            {register
              ? "Create an account to discover and book live events."
              : "Sign in to explore events and manage your tickets."}
          </p>
          {expired && (
            <ErrorNotice>
              Your session expired. Sign in again to continue.
            </ErrorNotice>
          )}
          {error && <ErrorNotice>{error}</ErrorNotice>}
          <form onSubmit={submit} className="field-stack">
            {register && (
              <label>
                Full name
                <input
                  name="name"
                  autoComplete="name"
                  placeholder="Aarav Shah"
                  required
                  maxLength={100}
                />
              </label>
            )}
            <label>
              Email address
              <input
                name="email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                required
                maxLength={254}
              />
            </label>
            <div className="password-field">
              <label htmlFor="auth-password">Password</label>
              <div>
                <input
                  id="auth-password"
                  name="password"
                  type={passwordVisible ? "text" : "password"}
                  autoComplete={register ? "new-password" : "current-password"}
                  aria-describedby={register ? "password-help" : undefined}
                  minLength={8}
                  maxLength={72}
                  required
                />
                <button
                  type="button"
                  className="icon-button"
                  aria-label={
                    passwordVisible ? "Hide password" : "Show password"
                  }
                  onClick={() => setPasswordVisible((visible) => !visible)}
                >
                  {passwordVisible ? (
                    <EyeOff size={19} aria-hidden />
                  ) : (
                    <Eye size={19} aria-hidden />
                  )}
                </button>
              </div>
              {register && (
                <small id="password-help">Use at least 8 characters.</small>
              )}
            </div>
            <button className="button primary full" disabled={pending}>
              {pending
                ? "Please wait…"
                : register
                  ? "Create account"
                  : "Sign in"}{" "}
              <ArrowRight size={17} aria-hidden />
            </button>
          </form>
          <p className="auth-switch">
            {register ? "Already have an account?" : "New to Frontrow?"}{" "}
            <Link to={register ? "/login" : "/register"} state={state}>
              {register ? "Sign in" : "Create an account"}
            </Link>
          </p>
        </div>
        <span className="auth-footer">
          Frontrow · Live events &amp; tickets
        </span>
      </section>
      <aside
        className="auth-art"
        aria-label="An audience watching a live concert"
      >
        <div>
          <h2>
            Good nights
            <br />
            start here.
          </h2>
          <ul className="auth-benefits">
            <li>
              <Compass size={18} aria-hidden /> Discover events by date,
              location and price
            </li>
            <li>
              <TicketCheck size={18} aria-hidden /> Keep QR tickets and
              printable PDFs together
            </li>
          </ul>
        </div>
      </aside>
    </main>
  );
}
