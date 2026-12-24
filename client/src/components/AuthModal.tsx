import { FormEvent, useEffect, useRef, useState } from "react";
import { ApiError, login, signup } from "../lib/api";
import { getInitials } from "../lib/cricket";
import { BrandEmblem } from "./CricketGraphics";
import type { AuthResponse, AuthUser } from "../types";

type AuthModalProps = {
  open: boolean;
  initialMode?: "login" | "signup";
  user: AuthUser | null;
  onClose: () => void;
  onAuthenticated: (auth: AuthResponse) => void;
  onLogout: () => void;
};

export function AuthModal({
  open,
  initialMode = "login",
  user,
  onClose,
  onAuthenticated,
  onLogout,
}: AuthModalProps) {
  const [mode, setMode] = useState<"login" | "signup">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const firstInputRef = useRef<HTMLInputElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

  // Save opener on open and restore focus when closed
  if (open && !wasOpenRef.current) {
    prevFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    wasOpenRef.current = true;
  } else if (!open && wasOpenRef.current) {
    wasOpenRef.current = false;
    const opener = prevFocusRef.current;
    prevFocusRef.current = null;
    if (opener && opener.isConnected) {
      window.setTimeout(() => opener.focus(), 0);
    }
  }

  // The parent passes a new onClose on every live ball, so keep it in a ref
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const signedIn = Boolean(user);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setShowPassword(false);
    setError(null);
  }, [open, initialMode]);

  // Runs only when the dialog opens, the tab changes or sign-in state changes
  useEffect(() => {
    if (!open) return;
    setError(null);
    const timer = window.setTimeout(() => {
      if (signedIn) closeBtnRef.current?.focus();
      else firstInputRef.current?.focus();
    }, 20);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((el) => el.offsetParent !== null);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, mode, signedIn]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(trimmedEmail)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (mode === "signup" && !name.trim()) {
      setError("Please enter your name.");
      return;
    }
    if (mode === "signup" && password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (!password) {
      setError("Please enter your password.");
      return;
    }

    setSubmitting(true);
    try {
      const auth =
        mode === "signup"
          ? await signup({ name: name.trim(), email: trimmedEmail, password })
          : await login({ email: trimmedEmail, password });
      setPassword("");
      onAuthenticated(auth);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409)
        setError("An account with this email already exists. Please log in.");
      else if (err instanceof ApiError) setError(err.message);
      else setError("Authentication failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-dialog-title"
      >
        <div className="auth-header-strip">
          <div className="auth-sheet-handle" aria-hidden="true" />
          <div className="auth-header-top">
            <div className="auth-header-brand">
              <BrandEmblem />
              <span className="auth-header-brand-name">Krikbuzz</span>
            </div>
            <button
              ref={closeBtnRef}
              type="button"
              className="modal-close modal-close--light"
              onClick={onClose}
              aria-label="Close dialog"
            >
              ✕
            </button>
          </div>
          <h2 id="auth-dialog-title" className="modal-title modal-title--light">
            {user ? "Signed in" : mode === "login" ? "Log in" : "Create account"}
          </h2>
          <p className="auth-header-sub">
            Log in to predict overs and ask about the match
          </p>
        </div>

        <div className="auth-modal-body">
          {user ? (
            <div className="signed-in-body">
              <div className="signed-in-row">
                <div className="signed-in-avatar" aria-hidden="true">
                  {getInitials(user.name)}
                </div>
                <div>
                  <div className="signed-in-name">{user.name}</div>
                  <div className="signed-in-email">{user.email}</div>
                </div>
              </div>
              <button
                type="button"
                className="btn-outline btn-full"
                onClick={() => {
                  onLogout();
                  onClose();
                }}
              >
                Log out
              </button>
            </div>
          ) : (
            <>
              <div className="auth-switch" role="tablist" aria-label="Authentication mode">
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "login"}
                  className={`auth-switch-btn ${mode === "login" ? "is-active" : ""}`}
                  onClick={() => {
                    setMode("login");
                    setShowPassword(false);
                    setError(null);
                  }}
                >
                  Log in
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "signup"}
                  className={`auth-switch-btn ${mode === "signup" ? "is-active" : ""}`}
                  onClick={() => {
                    setMode("signup");
                    setShowPassword(false);
                    setError(null);
                  }}
                >
                  Sign up
                </button>
              </div>

              <form className="auth-form" onSubmit={handleSubmit} noValidate>
                {mode === "signup" && (
                  <label className="field">
                    <span className="field-label">Name</span>
                    <input
                      ref={firstInputRef}
                      type="text"
                      className="field-input"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      autoComplete="name"
                      placeholder="Your name"
                      required
                    />
                  </label>
                )}

                <label className="field">
                  <span className="field-label">Email</span>
                  <input
                    ref={mode === "login" ? firstInputRef : undefined}
                    type="email"
                    className="field-input"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                    placeholder="you@example.com"
                    required
                  />
                </label>

                <label className="field">
                  <span className="field-label">Password</span>
                  <div className="field-input-wrap">
                    <input
                      type={showPassword ? "text" : "password"}
                      className="field-input field-input--password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete={mode === "login" ? "current-password" : "new-password"}
                      placeholder={mode === "signup" ? "At least 8 characters" : "Your password"}
                      required
                    />
                    <button
                      type="button"
                      className="password-toggle-btn"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      aria-pressed={showPassword}
                    >
                      {showPassword ? (
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                          <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                          <line x1="1" y1="1" x2="23" y2="23" />
                        </svg>
                      ) : (
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                      )}
                    </button>
                  </div>
                </label>

                {error && (
                  <div className="auth-error-box" role="alert">
                    <svg className="auth-error-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <circle cx="12" cy="12" r="10" />
                      <line x1="12" y1="8" x2="12" y2="12" />
                      <line x1="12" y1="16" x2="12.01" y2="16" />
                    </svg>
                    <span>{error}</span>
                  </div>
                )}

                <button type="submit" className="btn-primary btn-full auth-submit-btn" disabled={submitting}>
                  {submitting && <span className="auth-spinner" aria-hidden="true" />}
                  <span>
                    {submitting
                      ? mode === "login"
                        ? "Logging in…"
                        : "Creating account…"
                      : mode === "login"
                        ? "Log in"
                        : "Sign up"}
                  </span>
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}