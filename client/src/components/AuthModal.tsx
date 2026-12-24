import { FormEvent, useEffect, useRef, useState } from "react";
import { ApiError, login, signup } from "../lib/api";
import { getInitials } from "../lib/cricket";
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
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const firstInputRef = useRef<HTMLInputElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  // The parent passes a new onClose on every live ball, so keep it in a ref
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const signedIn = Boolean(user);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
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
      if (e.key === "Escape") onCloseRef.current();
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
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-dialog-title"
      >
        <div className="modal-header">
          <h2 id="auth-dialog-title" className="modal-title">
            {user ? "Signed in" : mode === "login" ? "Log in" : "Create account"}
          </h2>
          <button
            ref={closeBtnRef}
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label="Close dialog"
          >
            ✕
          </button>
        </div>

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
                <input
                  type="password"
                  className="field-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  placeholder={mode === "signup" ? "At least 8 characters" : "Your password"}
                  required
                />
              </label>

              {error && (
                <div className="inline-feedback feedback-error" role="alert">
                  {error}
                </div>
              )}

              <button type="submit" className="btn-primary btn-full" disabled={submitting}>
                {submitting
                  ? mode === "login"
                    ? "Logging in…"
                    : "Creating account…"
                  : mode === "login"
                    ? "Log in"
                    : "Sign up"}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}